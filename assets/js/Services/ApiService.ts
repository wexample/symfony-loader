import AppService from '../Class/AppService';
import AbstractApiEntitiesClient from "@wexample/js-api-entity/Common/AbstractApiEntitiesClient";
import InvariantViolationError from '../Errors/InvariantViolationError';
import type { ComputingWatcher } from '@wexample/js-api/Common/AbstractApiClient';
import RequestActivityService from './RequestActivityService';

export type RenderNodeApiType = {
  getApiClient(): AbstractApiEntitiesClient;
};

// The application's api client (App.createApiClient()). A read the api
// answers "being computed" into an entity (symfony-api's X-Computed-Entity) is
// waited for on that entity's live updates — the one way records are listened
// to (LiveUpdatesService, connectToEntity) —, asked again as soon as it is
// updated. What it sends is counted while on its way (RequestActivityService).
export default class ApiService extends AppService {
  public static serviceName: string = 'api';
  public static dependencies: typeof AppService[] = [RequestActivityService];
  private client: AbstractApiEntitiesClient | null = null;

  registerHooks() {
    return {
      app: {
        async hookLoadLayoutRenderData() {
          if (!this.client) {
            this.client = this.app.createApiClient?.() ?? null;
            this.client?.setComputingWatcher(this.computingWatcher());
            this.client?.setActivityListener(this.activityListener());
          }
        },
      },
    };
  }

  registerMethods() {
    return {
      renderNode: {
        getApiClient: () => {
          return (this.app.getService(ApiService) as ApiService).getClient();
        }
      }
    }
  }

  getClient() {
    if (!this.client) {
      throw new InvariantViolationError({
        message: 'API client is missing. Override App.createApiClient() to provide one.',
        code: 'ERR_API_CLIENT_MISSING',
      });
    }

    return this.client;
  }

  setClient(client: AbstractApiEntitiesClient): void {
    this.client = client;
    client.setComputingWatcher(this.computingWatcher());
    client.setActivityListener(this.activityListener());
  }

  private activityListener() {
    return (this.app.getService(RequestActivityService) as RequestActivityService).listener();
  }

  // Resolved at the entity's first update; let go when the wait ends anyway.
  private computingWatcher(): ComputingWatcher {
    return ({ entityName, id }, signal) => new Promise((resolve, reject) => {
      const live = this.app.services.liveUpdates;

      if (!live) {
        reject(new Error('No live updates to listen to.'));

        return;
      }

      const owner = {};
      const letGo = () => live.disconnectOwner(owner);
      signal.addEventListener('abort', letGo, { once: true });

      live.connectToEntity({
        entityName,
        id,
        owner,
        onMessage: () => {
          letGo();
          resolve(undefined);
        },
      }).then(() => {
        if (signal.aborted) {
          letGo();
        }
      }, reject);
    });
  }
}
