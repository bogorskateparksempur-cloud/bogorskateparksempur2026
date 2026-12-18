// A cashier terminal built from the REAL POS modules. It mirrors what src/App.tsx does around them (tests/contract.test.mjs
// pins that App.tsx calls the same functions in the same order), so what runs here is the code the screen runs.
import { loadCatalog, loadOutletState } from '../../../src/lib/coreReadModels.mjs';
import { prepareSaleForPayment, takePayment } from '../../../src/lib/checkoutFlow.mjs';
import { api, core } from './core-kit.mjs';

export class Terminal {
  constructor(db, store, user = store.users.cashier, { maxRows = 1000 } = {}) {
    this.db = db;
    this.store = store;
    this.user = user;
    this.client = db.client(user, { maxRows });
    this.catalog = null;
    this.state = null;
    this.sessionId = null;
    /** What the app persists once the draft exists ({saleId, transactionNumber}); a retry after a crash starts from it. */
    this.pending = null;
  }

  /** What App.loadBase + App.loadOutlet do on start-up and on every poll. */
  async refresh() {
    this.catalog = await loadCatalog(this.client);
    this.state = await loadOutletState(this.client, { outletId: this.catalog.store.id, userId: this.user.id });
    this.sessionId = this.state.session?.id ?? null;
    return this;
  }

  priceOf(variantId) {
    return this.catalog.prices.find((p) => p.variant_id === variantId)?.selling_price;
  }

  /** The total the screen shows for a cart, from the terminal's own (possibly stale) prices. */
  quote(cart) {
    return cart.reduce((sum, line) => sum + (this.priceOf(line.variantId) ?? 0) * line.quantity, 0);
  }

  get variantById() {
    return new Map(this.catalog.variants.map((v) => [v.id, v]));
  }

  newAttempt() {
    return core.newAttempt();
  }

  /**
   * One press of "Bayar". `pendingSale` is what a pending attempt remembers ({saleId, transactionNumber}); `expectedAmount`
   * is the amount the screen would charge (the quote, or the server total a previous press adopted).
   */
  async checkout({ cart, tender = 'cash', attempt, expectedAmount = this.quote(cart), pendingSale = null, providerReference = null, apiOverride = null }) {
    const callApi = apiOverride ?? api; // tests inject a flaky network here (a call that fails after the server has acted)
    const lines = cart.map((l) => ({ variant_id: l.variantId, quantity: l.quantity, discount_amount: 0, discount_approval_id: null }));
    const prepared = await prepareSaleForPayment({
      client: this.client, api: callApi, outletId: this.store.outlet.id, sessionId: this.sessionId, lines,
      keys: { clientTransactionId: attempt.clientTransactionId, draftKey: attempt.draftKey },
      pendingSale, expectedAmount, cartVariantIds: cart.map((l) => l.variantId), variantById: this.variantById,
      onDraftCreated: async (pending) => { this.pending = pending; },
    });
    if (prepared.verdict.decision !== 'pay') return { outcome: prepared.verdict.decision, ...prepared };
    const taken = await takePayment({
      client: this.client, api: callApi, saleId: prepared.saleId, tender, verdict: prepared.verdict, paymentKey: attempt.paymentKey, providerReference,
    });
    return { outcome: tender === 'cash' ? 'paid' : 'unverified', ...prepared, ...taken };
  }
}

export const cartOf = (store, ...picks) => picks.map(([index, quantity]) => ({ variantId: store.variants[index].id, quantity }));
