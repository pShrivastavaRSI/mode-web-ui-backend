/**
 * THE DATA CONTRACT
 * -----------------
 * The screens never read JSON files or call fetch. They call a DAO (data access object) with the methods below.
 * Two adapters implement it:
 *   - jsonAdapter.js : reads the files in /public/data (what you run today)
 *   - httpAdapter.js : calls a REST service (what you switch to later). Endpoints are listed in ENDPOINTS.
 * Every method returns a Promise, so the screens already behave correctly when the data comes over a network.
 *
 * @typedef {Object} LoadDao
 * @property {() => Promise<Rules>}                          getRules              business settings and lookups
 * @property {() => Promise<Templates>}                      getTemplates          draft message wording
 * @property {() => Promise<Health>}                         getHealth             Health view figures
 * @property {() => Promise<CreateLoadInput>}                getCreateLoadSample   example input for the Create load form
 * @property {() => Promise<Load[]>}                         listLoads
 * @property {(id: string) => Promise<Load>}                 getLoad
 * @property {(req: CreateLoadRequest) => Promise<Load>}     createLoad            service validates, builds the load, attaches carriers
 * @property {(load: Load) => Promise<Load>}                 saveLoad              store the load after any change
 * @property {(id: string) => Promise<Load>}                 resetLoad             back to how the load first arrived
 * @property {(id: string) => Promise<void>}                 deleteLoad            remove a load entirely
 *
 * @typedef {Object} CreateLoadInput   snake_case: the payload MODE sends
 * @property {number} customer_id  @property {string} src  @property {string} dest  @property {string} pickup_time
 * @property {string} delivery_time
 * @property {number} weight  @property {number} price  @property {string} equipment_group
 * @property {string} pickup_facility_id  @property {string} delivery_facility_id  @property {string} tender_accepted_utc
 * @property {number} stop_count  @property {string} load_method  @property {string} as_of_ts  @property {string} mode
 *
 * @typedef {Object} CreateLoadRequest
 * @property {CreateLoadInput} input
 * @property {'Contract'|'Spot'} rateType   not part of the MODE payload: chosen on the form until Pricing can look it up
 *
 * @typedef {Object} Load   camelCase: the load as the screens use it
 * @property {string} id
 * @property {{id:number,name:string}} customer
 * @property {string} lane  @property {string} pickup  @property {string} delivery  @property {string} trailer
 * @property {string} distanceNote  @property {string} noticeLabel
 * @property {'Contract'|'Spot'} rateType
 * @property {number} contractRate      0 when there is no contract rate on file
 * @property {number} rate              what the customer pays (all in, before fuel)
 * @property {number} marketRate  @property {number} openingOffer  @property {number} minMarginPct
 * @property {boolean} convertedToSpot  @property {number} previousRate  @property {string} banner  @property {string} spotReason
 * @property {[boolean,boolean,boolean]} approvals   Gate 1, 2, 3
 * @property {CustomerConfirm} customerConfirm
 * @property {number} freezeHours       how long one carrier holds the offer before the next carrier opens
 * @property {boolean} exhausted  @property {boolean} reordered  @property {boolean} tnxPosted
 * @property {Carrier[]} carriers       the Coverage agent's order
 * @property {string[]} history
 * @property {CreateLoadInput|null} input   the payload this load was created from, if any
 * @property {Array<[string,string,string]>|null} intakeRows
 *
 * @typedef {Object} CustomerConfirm
 * @property {'not_sent'|'waiting'|'confirmed'|'declined'|'follow_up'} status
 * @property {string|null} sentAt  ISO time the email (or last reminder) went out
 * @property {number} windowHours  @property {number} extendHours  @property {number} reminders
 * @property {number} skipMinutes  demo only: minutes "fast-forwarded"
 * @property {string} emailText  @property {string} reminderText  @property {string} followUpNote
 *
 * @typedef {Object} Carrier
 * @property {string} name  @property {'Email'|'Call'} channel  @property {string} contact
 * @property {number} counterBase       demo only: where this carrier would counter first
 * @property {string} note
 * @property {'waiting'|'draft'|'out'|'counter'|'declined'|'silent'|'skipped'|'accepted'} status
 * @property {number} price             our current offer
 * @property {number} counterValue      their latest counter
 * @property {number} rounds
 * @property {'offer'|'revised'|'counter'} draftKind
 * @property {string} messageText  @property {string} replyText
 * @property {number} ourCounter  @property {number} revisedPrice
 * @property {string|null} offeredAt  ISO time the offer went out
 * @property {number} skipMinutes       demo only
 *
 * @typedef {Object} Rules      see public/data/rules.json
 * @typedef {Object} Templates  see public/data/templates.json
 * @typedef {Object} Health     see public/data/health.json
 */

/**
 * Backend today: /loads, /create-load-sample, /carrier-recommendations, /health, /api-health.
 * Still missing from the backend: /rules, /templates, and all save endpoints (create/save/reset/delete loads).
 *
 * Paths the HTTP adapter calls, relative to VITE_API_BASE_URL. Rename them here if your service differs.
 */
export const ENDPOINTS = {
  rules: { method: 'GET', path: '/rules' },
  templates: { method: 'GET', path: '/templates' },
  health: { method: 'GET', path: '/health' },
  createLoadSample: { method: 'GET', path: '/create-load-sample' },
  carrierRecommendations: { method: 'GET', path: '/carrier-recommendations', query: 'src, dest, customer_id, max_carriers' },
  listLoads: { method: 'GET', path: '/loads', response: '{ loads: Load[] }' },
  getLoad: { method: 'GET', path: '/loads/{id}', response: 'Load' },
  createLoad: { method: 'POST', path: '/loads', body: '{ input, rateType }', response: 'Load (201) | 422 { checks }' },
  saveLoad: { method: 'PUT', path: '/loads/{id}', body: 'Load', response: 'Load' },
  resetLoad: { method: 'POST', path: '/loads/{id}/reset', response: 'Load' },
  deleteLoad: { method: 'DELETE', path: '/loads/{id}', response: '204 no content' },
};
