import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import supertest from 'supertest';
import type { SpotifyApi } from '@fostertheweb/spotify-web-sdk';
import { SpotifyApiHandler } from '@aurora/modules/spotify';
import { TestEnvironment, type TestApp } from '../shared/test-app';
import { expectApiError, expectValidationError } from '../shared/response-matchers';
import { createIntegrationKey } from '../shared/api-key';

let testApp: TestApp;

beforeAll(async () => {
  testApp = await TestEnvironment.getInstance().getTestApp();
});

describe('GET /api/spotify/login', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/spotify/login');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 302 with auth (redirects to Spotify auth URL)', async () => {
    // ACT
    const res = await testApp.authorizedAgent.get('/api/spotify/login');

    // ASSERT
    expect(res.status).toBe(302);
  });
});

describe('GET /api/spotify/callback', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/spotify/callback');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 400 with auth (missing required state query param → tsoa validation)', async () => {
    // ACT
    const res = await testApp.authorizedAgent.get('/api/spotify/callback');

    // ASSERT
    expect(res.status).toBe(400);
  });
});

describe('GET /api/spotify/user/current', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/spotify/user/current');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 204 with auth (no active Spotify user → no content)', async () => {
    // ACT
    const res = await testApp.authorizedAgent.get('/api/spotify/user/current');

    // ASSERT
    expect(res.status).toBe(204);
  });
});

describe('GET /api/spotify/users', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/spotify/users');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 200 with auth', async () => {
    // ACT
    const res = await testApp.authorizedAgent.get('/api/spotify/users');

    // ASSERT
    expect(res.status).toBe(200);
    expect(res.body).toBeInstanceOf(Array);
  });
});

describe('DELETE /api/spotify/users/{id}', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.delete('/api/spotify/users/1');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 404 with auth for a nonexistent user id', async () => {
    // ACT
    const res = await testApp.authorizedAgent.delete('/api/spotify/users/999999');

    // ASSERT
    expect(res.status).toBe(404);
  });
});

describe('POST /api/spotify/users/{id}/switch', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.post('/api/spotify/users/1/switch');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 404 with auth for a nonexistent user id', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/spotify/users/999999/switch');

    // ASSERT
    expect(res.status).toBe(404);
  });
});

describe('GET /api/spotify/profile', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/spotify/profile');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 204 with auth (no active Spotify user → no content)', async () => {
    // ACT
    const res = await testApp.authorizedAgent.get('/api/spotify/profile');

    // ASSERT
    expect(res.status).toBe(204);
  });
});

describe('GET /api/spotify/currently-playing', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/spotify/currently-playing');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 500 with auth (musicEmitter not initialized)', async () => {
    // ACT
    const res = await testApp.authorizedAgent.get('/api/spotify/currently-playing');

    // ASSERT
    expect(res.status).toBe(500);
  });

  it('returns 403 with an integration key scoped to a different endpoint', async () => {
    // ARRANGE
    const key = await createIntegrationKey(['someOtherEndpoint']);

    // ACT
    const res = await testApp.unauthorizedAgent
      .get('/api/spotify/currently-playing')
      .set('X-API-Key', key);

    // ASSERT
    expectApiError(res, 403);
  });

  it('passes auth with an integration key scoped to getSpotifyCurrentlyPlaying (500: musicEmitter not initialized)', async () => {
    // ARRANGE
    const key = await createIntegrationKey(['getSpotifyCurrentlyPlaying']);

    // ACT
    const res = await testApp.unauthorizedAgent
      .get('/api/spotify/currently-playing')
      .set('X-API-Key', key);

    // ASSERT
    expect(res.status).toBe(500);
  });
});

describe('GET /api/spotify/tracks/{id}', () => {
  const track = {
    name: 'Song',
    artists: [{ name: 'First' }, { name: 'Second' }],
    album: { images: [{ url: 'https://example.com/large.jpg' }, { url: 'small' }] },
    duration_ms: 222_973,
  };

  function mockSpotify(get: (id: string) => Promise<object>) {
    const getTrack = vi.fn(get);
    vi.spyOn(SpotifyApiHandler.getInstance(), 'client', 'get').mockReturnValue({
      tracks: { get: getTrack },
    } as unknown as SpotifyApi);
    return getTrack;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 401 without auth', async () => {
    expectApiError(await testApp.unauthorizedAgent.get('/api/spotify/tracks/abc'), 401);
  });

  it.each([
    ['avico', 200],
    ['board', 403],
    ['bac', 403],
  ])('answers %s with %i', async (role, status) => {
    mockSpotify(async () => track);
    const agent = supertest.agent(testApp.app);
    await agent.post('/api/auth/mock').send({ id: role, name: role, roles: [role] });

    expect((await agent.get('/api/spotify/tracks/abc')).status).toBe(status);
  });

  it('returns the details of the track', async () => {
    const getTrack = mockSpotify(async () => track);

    const res = await testApp.authorizedAgent.get('/api/spotify/tracks/abc');

    expect(getTrack).toHaveBeenCalledWith('abc');
    expect(res.body).toEqual({
      title: 'Song',
      artist: 'First, Second',
      coverUrl: 'https://example.com/large.jpg',
      durationMs: 222_973,
    });
  });

  it('returns no cover when the album has none', async () => {
    mockSpotify(async () => ({ ...track, album: { images: [] } }));

    const res = await testApp.authorizedAgent.get('/api/spotify/tracks/abc');

    expect(res.body.coverUrl).toBeNull();
  });

  it('gives a reason when Spotify is not connected', async () => {
    const res = await testApp.authorizedAgent.get('/api/spotify/tracks/abc');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ reason: 'Spotify is not connected.' });
  });

  it('gives a reason when Spotify gives an error', async () => {
    mockSpotify(async () => {
      throw new Error('Unrecognised response code: 404');
    });

    const res = await testApp.authorizedAgent.get('/api/spotify/tracks/abc');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ reason: 'Spotify could not find this song.' });
  });

  it('refuses an ID that would change the request to Spotify', async () => {
    const getTrack = mockSpotify(async () => track);

    const res = await testApp.authorizedAgent.get('/api/spotify/tracks/abc%2F..%2F..%2Fme');

    expectValidationError(res);
    expect(getTrack).not.toHaveBeenCalled();
  });
});

describe('POST /api/spotify/skip', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.post('/api/spotify/skip');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 204 with auth (skip acknowledged, no content)', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/spotify/skip');

    // ASSERT
    expect(res.status).toBe(204);
  });
});
