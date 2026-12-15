import ApiHttpError from '@wexample/js-api/Common/Errors/ApiHttpError';
import { renderDataExpand } from '../Helper/RenderDataHelper';
import AdaptiveClient from '../Class/AdaptiveClient';
import AppService from '../Class/AppService';
import AdaptiveResponseInterface from '../Interfaces/AdaptiveResponseInterface';
import RenderDataInterface from '../Interfaces/RenderData/RenderDataInterface';
import RequestOptionsInterface from '../Interfaces/RequestOptions/RequestOptionsInterface';
import ComponentsService from './ComponentsService';
import ErrorService from './ErrorService';
import RequestActivityService from './RequestActivityService';

export default class AdaptiveService extends AppService {
  public static dependencies: typeof AppService[] = [ComponentsService, ErrorService, RequestActivityService];
  public static serviceName: string = 'adaptive';

  private adaptiveClient: AdaptiveClient | null = null;

  private getClient(): AdaptiveClient {
    if (!this.adaptiveClient) {
      this.adaptiveClient = new AdaptiveClient({
        onError: (error) => {
          this.app.services.error?.capture(error, {
            severity: 'error',
            context: { source: 'adaptive.request' },
          });
        },
      });
      // A page asked in the background is traffic too.
      this.adaptiveClient.setActivityListener((this.app.getService(RequestActivityService) as RequestActivityService).listener());
    }
    return this.adaptiveClient;
  }

  async requestData(
    path: string,
    requestOptions: RequestOptionsInterface = {}
  ): Promise<AdaptiveResponseInterface> {
    try {
      const method = (requestOptions.method ?? 'GET').toUpperCase();
      const client = this.getClient();
      const kyOptions: Record<string, any> = {
        context: {
          // A page the server rendered for its own error is delivered, not
          // lost: it is shown below, and is no failure to report.
          onError: ({ error }) => !AdaptiveService.isRenderedResponse(error),
        },
      };
      if (requestOptions.headers) {
        kyOptions.headers = requestOptions.headers;
      }
      if (requestOptions.body !== undefined) {
        kyOptions.body = requestOptions.body;
      }
      if (requestOptions.signal) {
        kyOptions.signal = requestOptions.signal;
      }

      const response = method === 'POST'
        ? await client.post({ path, options: kyOptions })
        : await client.get({ path, options: kyOptions });

      const data = await response.json() as AdaptiveResponseInterface;
      if (typeof data.ok !== 'boolean') {
        data.ok = true;
      }
      return data;
    } catch (error) {
      if (AdaptiveService.isRenderedResponse(error)) {
        return (error as ApiHttpError).payload as AdaptiveResponseInterface;
      }

      // Given up by the reader: nothing went wrong, nothing to say.
      if (requestOptions.signal?.aborted) {
        return { ok: false, responseType: 'error' } as AdaptiveResponseInterface;
      }

      this.app.services.error?.capture(error, {
        title: 'Failed to parse JSON response.',
        severity: 'error',
        context: { source: 'adaptive.request', details: { path } },
      });
      return { ok: false, responseType: 'error' } as AdaptiveResponseInterface;
    }
  }

  // An error status whose body is still a render — a missing view, an
  // exception page — rather than a failure to answer at all.
  private static isRenderedResponse(error: unknown): boolean {
    const payload = error instanceof ApiHttpError ? error.payload as any : null;

    return typeof payload?.responseType === 'string' && payload.responseType !== 'error';
  }

  get(
    path: string,
    requestOptions: RequestOptionsInterface = {}
  ): Promise<any> {
    requestOptions.callerPage =
      requestOptions.callerPage || this.app.layout.pageFocused;

    Object.freeze(requestOptions);

    return this.requestData(path, requestOptions).then(
      async (renderData: AdaptiveResponseInterface) => {
        return this.handleRenderData(renderData as RenderDataInterface, requestOptions);
      }
    );
  }

  post(
    path: string,
    requestOptions: RequestOptionsInterface = {}
  ): Promise<any> {
    requestOptions.method = requestOptions.method || 'POST';
    requestOptions.callerPage =
      requestOptions.callerPage || this.app.layout.pageFocused;

    Object.freeze(requestOptions);

    return this.requestData(path, requestOptions).then(
      async (renderData: AdaptiveResponseInterface) => {
        return this.handleRenderData(renderData as RenderDataInterface, requestOptions);
      }
    );
  }

  async handleRenderData(
    renderData: RenderDataInterface,
    requestOptions: RequestOptionsInterface = {}
  ): Promise<RenderDataInterface> {
    if (renderData.ok === false) {
      return renderData;
    }

    // Sent compact: put back whole before anything reads it.
    renderDataExpand(renderData);
    renderData.requestOptions = requestOptions;

    // Preparing render data is executed in render node creation,
    // but at this point layout already exists,
    // so we run it manually.
    await this.app.services.layouts.prepareRenderData(renderData);

    // Wait render data loading to continue.
    return this.app.loadLayoutRenderData(renderData).then(async () => {
      // Activate every new render node.
      await this.app.layout.setNewTreeRenderNodeReady();

      return renderData;
    });
  }
}
