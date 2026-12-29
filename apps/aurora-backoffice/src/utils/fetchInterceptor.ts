import { type HttpApiException } from '@gewis/aurora-api-client';
import { client } from '@gewis/aurora-api-client/client';
import { toastError } from '@/utils/toastHandler';

/**
 * Fetch interceptor
 * Handles errors and toasts
 */
client.interceptors.response.use((response: Response) => {
  // Let toast implicitly handle each error
  if (response.status >= 400) {
    let httpException: HttpApiException | undefined;
    void response
      .clone()
      .json()
      .then((err: string | (HttpApiException & { reason?: string })) => {
        if (typeof err === 'string') {
          toastError({ title: 'Request refused', body: err });
          return;
        }
        toastError({
          title: err.name ?? 'Request refused',
          body: err.message ?? err.reason ?? '',
        });
        httpException = err;
      });
    if (httpException) {
      throw new Error(httpException.message);
    }
  }
  // The only responsibility of a promise is now to "clean up" any side effects of errors
  // The actual error logging is handled by the interceptor and toast handler
  return response;
});
