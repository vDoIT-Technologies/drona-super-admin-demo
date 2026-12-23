// Everything the Production screens read or change goes through `production`.
// It uses sample data until the endpoints below exist; then set VITE_PRODUCTION_API=live and the screens stay as they are.
import { api } from '../api.js';
import * as sample from './production.mock.js';

const at = (id) => encodeURIComponent(id);

// The server takes the person from the session, so `by` is only used by the sample version.
const live = {
  meta: () => api.get('/production/plant-b/meta'),

  listCards: () => api.get('/production/cards'),
  getCard: (id) => api.get(`/production/cards/${at(id)}`),
  createCard: (draft, { final }) => api.post('/production/cards', { ...draft, final }),
  updateCard: (id, draft, { final }) => api.put(`/production/cards/${at(id)}`, { ...draft, final }),
  approveCard: (id) => api.post(`/production/cards/${at(id)}/approve`),

  listRuns: () => api.get('/production/runs'),
  getRun: (id) => api.get(`/production/runs/${at(id)}`),
  createRun: (body) => api.post('/production/runs', body),
  saveRunPacks: (id, packs) => api.put(`/production/runs/${at(id)}/packs`, { packs }),
  setRunStatus: (id, status) => api.post(`/production/runs/${at(id)}/status`, { status }),

  listMaterials: () => api.get('/production/materials'),
  fixCount: (id, qty) => api.post(`/production/materials/${at(id)}/count`, { qty: Number(qty) }),
  listInward: () => api.get('/production/inward'),
  receiveInward: (id) => api.post(`/production/inward/${at(id)}/receive`),
  listRequests: () => api.get('/production/material-requests'),
};

export const usingSample = import.meta.env.VITE_PRODUCTION_API !== 'live';
export const production = usingSample ? sample : live;
export const resetSample = sample.resetSample;
