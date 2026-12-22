import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { userFromCookieHeader, userFromRequest } from '../auth.js';
import * as service from './service.js';

const optionValueSchema = z.union([z.string(), z.array(z.string())]);

const createTournamentBody = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  format: z.enum(['single_elimination', 'swiss', 'double_elimination', 'team_arena', 'free']),
  participantType: z.enum(['solo', 'team']).optional(),
  autoCreate: z.boolean().optional(),
  defaultGameId: z.string().min(1).max(32),
  defaultOptions: z.record(optionValueSchema).optional(),
  matchNote: z.string().max(2000).optional(),
  config: z
    .object({
      swissRounds: z.number().int().min(1).max(30).optional(),
      thirdPlace: z.boolean().optional(),
    })
    .optional(),
  teams: z.array(z.string().min(1).max(60)).max(64).optional(),
});

const updateTournamentBody = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  autoCreate: z.boolean().optional(),
  defaultGameId: z.string().min(1).max(32).optional(),
  defaultOptions: z.record(optionValueSchema).optional(),
  matchNote: z.string().max(2000).optional(),
  config: z
    .object({
      swissRounds: z.number().int().min(1).max(30).optional(),
      thirdPlace: z.boolean().optional(),
    })
    .optional(),
});

const teamBody = z.object({ name: z.string().min(1).max(60) });
const registerBody = z.object({ teamId: z.string().min(1).max(64).nullable().optional() });
const assignEntryBody = z.object({ teamId: z.string().min(1).max(64).nullable() });
const fixtureBody = z.object({
  gameId: z.string().min(1).max(32).optional(),
  options: z.record(optionValueSchema).optional(),
  note: z.string().max(2000).optional(),
});
const resultBody = z.object({
  winnerEntryId: z.string().min(1).max(64).nullable().optional(),
  clear: z.boolean().optional(),
});
const finalRanksBody = z.object({
  ranks: z
    .array(
      z.object({
        key: z.string().min(1).max(64),
        rank: z.number().int().min(1).max(1024),
        note: z.string().max(500).optional(),
      }),
    )
    .max(1024),
});

export async function registerTournamentRoutes(app: FastifyInstance): Promise<void> {
  service.subscribeTournamentBus();

  app.get('/api/tournaments', async (request) => {
    const user = userFromCookieHeader(request.headers.cookie);
    return service.listTournaments(user);
  });

  app.get('/api/tournaments/:id', async (request) => {
    const user = userFromCookieHeader(request.headers.cookie);
    const { id } = request.params as { id: string };
    return service.getTournamentView(user, id);
  });

  app.post('/api/tournaments', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const body = createTournamentBody.parse(request.body ?? {});
    const tournament = service.createTournament(user, body);
    return { tournament };
  });

  app.patch('/api/tournaments/:id', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = updateTournamentBody.parse(request.body ?? {});
    const tournament = service.updateTournament(user, id, body);
    return { tournament };
  });

  app.delete('/api/tournaments/:id', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return service.deleteTournament(user, id);
  });

  app.post('/api/tournaments/:id/start', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return { tournament: service.startTournament(user, id) };
  });

  app.post('/api/tournaments/:id/finish', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return { tournament: service.finishTournament(user, id) };
  });

  app.post('/api/tournaments/:id/teams', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = teamBody.parse(request.body ?? {});
    return { tournament: service.addTeam(user, id, body.name) };
  });

  app.patch('/api/tournaments/:id/teams/:teamId', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id, teamId } = request.params as { id: string; teamId: string };
    const body = teamBody.parse(request.body ?? {});
    return { tournament: service.renameTeam(user, id, teamId, body.name) };
  });

  app.delete('/api/tournaments/:id/teams/:teamId', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id, teamId } = request.params as { id: string; teamId: string };
    return { tournament: service.deleteTeam(user, id, teamId) };
  });

  app.post('/api/tournaments/:id/register', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = registerBody.parse(request.body ?? {});
    return { tournament: service.registerForTournament(user, id, body.teamId ?? null) };
  });

  app.delete('/api/tournaments/:id/register', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return { tournament: service.withdrawFromTournament(user, id) };
  });

  app.patch('/api/tournaments/:id/entries/:entryId', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id, entryId } = request.params as { id: string; entryId: string };
    const body = assignEntryBody.parse(request.body ?? {});
    return { tournament: service.assignEntryTeam(user, id, entryId, body.teamId) };
  });

  app.delete('/api/tournaments/:id/entries/:entryId', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id, entryId } = request.params as { id: string; entryId: string };
    return { tournament: service.removeEntry(user, id, entryId) };
  });

  app.patch('/api/tournaments/:id/fixtures/:fixtureId', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id, fixtureId } = request.params as { id: string; fixtureId: string };
    const body = fixtureBody.parse(request.body ?? {});
    return { tournament: service.updateFixtureSettings(user, id, fixtureId, body) };
  });

  app.post('/api/tournaments/:id/fixtures/:fixtureId/result', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id, fixtureId } = request.params as { id: string; fixtureId: string };
    const body = resultBody.parse(request.body ?? {});
    const winner = body.clear ? null : body.winnerEntryId ?? null;
    return { tournament: service.setFixtureResult(user, id, fixtureId, winner) };
  });

  app.post('/api/tournaments/:id/fixtures/:fixtureId/abort', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id, fixtureId } = request.params as { id: string; fixtureId: string };
    return { tournament: service.abortFixtureMatch(user, id, fixtureId) };
  });

  app.put('/api/tournaments/:id/final-ranks', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = finalRanksBody.parse(request.body ?? {});
    return { tournament: service.setFinalRanks(user, id, body.ranks) };
  });
}
