import AppService from '../Class/AppService';
import EventsService from './EventsService';
import type { RequestActivityListener } from '@wexample/js-api/Common/AbstractApiClient';

export class RequestActivityServiceEvents {
  // How many requests are on their way changed: `{ pending, method, url, type }`,
  // the request that changed it.
  public static CHANGED: string = 'request-activity:changed';
}

// The requests the application's clients send in the background — the api's
// (ApiService), the pages' (AdaptiveService) —, counted while they are on
// their way: what an indicator of the traffic lights on (the design system's
// live-update-status). Each client hands it what it sends (`listener()`).
export default class RequestActivityService extends AppService {
  public static serviceName: string = 'requestActivity';
  public static dependencies: typeof AppService[] = [EventsService];

  private pending: number = 0;

  getPending(): number {
    return this.pending;
  }

  listener(): RequestActivityListener {
    return ({ type, method, url }) => {
      this.pending = Math.max(0, this.pending + (type === 'start' ? 1 : -1));
      this.app.services.events.trigger(RequestActivityServiceEvents.CHANGED, {
        pending: this.pending,
        type,
        method,
        url,
      });
    };
  }
}
