import { createApiClient } from './api';
import { API_BASE_URL } from './config';

/** The one HTTP client of the app. Tests replace it with `vi.mock('../lib/api-client')`. */
export const api = createApiClient({ baseUrl: API_BASE_URL });
