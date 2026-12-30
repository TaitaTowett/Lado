"use client";

import { FormEvent, useEffect, useState } from "react";

const API_URL = `${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "")}/api/v1`;
type Domain = { id: string; domainName: string; status: string; registeredAt: string };
type Candidate = { domainName: string; providerCost: string; currency: string };
type Quote = {
  id: string;
  domainName: string;
  providerCostUsd: string;
  ladoFeeUsd: string;
  fxRate: string;
  fxRateDate: string;
  totalKes: number;
  expiresAt: string;
};
type Order = { id: string; status: string; customerMessage?: string };
type Props = { organizationId: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { message?: string | string[] };
    throw new Error(Array.isArray(body.message) ? body.message.join(", ") : body.message || `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export function DomainsPanel({ organizationId }: Props) {
  const [domains, setDomains] = useState<Domain[]>([]);
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!organizationId) return;
    let active = true;
    api<Domain[]>(`/organizations/${organizationId}/domains`)
      .then((result) => { if (active) setDomains(result); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load domains"); });
    return () => { active = false; };
  }, [organizationId]);

  useEffect(() => {
    if (!order || !["PAYMENT_PENDING", "PAYMENT_REVIEW", "PAID", "FULFILLING"].includes(order.status)) return;
    const timer = window.setInterval(() => {
      api<Order>(`/commerce/domain-orders/${order.id}`)
        .then((updated) => {
          setOrder(updated);
          if (updated.status === "COMPLETED") {
            api<Domain[]>(`/organizations/${organizationId}/domains`).then(setDomains).catch(() => undefined);
          }
        })
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not check payment status"));
    }, 4000);
    return () => window.clearInterval(timer);
  }, [order, organizationId]);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setQuote(null); setCandidates([]); setWorking(true);
    try {
      setCandidates(await api<Candidate[]>("/commerce/domain-search", { method: "POST", body: JSON.stringify({ organizationId, query, limit: 10 }) }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Search failed"); }
    finally { setWorking(false); }
  }

  async function getQuote(domainName: string) {
    setError(""); setWorking(true);
    try {
      const result = await api<Quote>("/commerce/domain-quotes", { method: "POST", body: JSON.stringify({ organizationId, domainName }) });
      setQuote(result); setOrder(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not quote domain"); }
    finally { setWorking(false); }
  }

  async function purchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!quote) return;
    const form = new FormData(event.currentTarget);
    setError(""); setWorking(true);
    const contact = {
      firstName: String(form.get("firstName")), lastName: String(form.get("lastName")),
      email: String(form.get("email")), phone: String(form.get("contactPhone")),
      address1: String(form.get("address1")), city: String(form.get("city")),
      postalCode: String(form.get("postalCode")), country: String(form.get("country")),
    };
    try {
      const result = await api<Order>("/commerce/domain-orders", { method: "POST", body: JSON.stringify({
        organizationId, quoteId: quote.id, confirmedAmountKes: quote.totalKes,
        userConfirmedPurchase: true, phoneNumber: String(form.get("mpesaPhone")), contact,
      }) });
      setOrder(result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start M-Pesa checkout"); }
    finally { setWorking(false); }
  }

  const quoteExpired = quote ? new Date(quote.expiresAt).getTime() <= Date.now() : false;
  return <div className="domain-workspace">
    <section className="panel">
      <div className="panel-heading"><div><h2>Find your domain</h2><p className="muted">Search available names and pay securely with an M-Pesa prompt.</p></div><span className="count-pill">OpenSRS reseller</span></div>
      <form className="inline-form domain-search" onSubmit={search}>
        <label className="sr-only" htmlFor="domain-query">Domain name</label>
        <input id="domain-query" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="yourproject or yourproject.com" required minLength={1} maxLength={100} />
        <button className="button primary" disabled={working}>{working ? "Searching…" : "Search domains"}</button>
      </form>
      {error && <p className="notice error" role="alert">{error}</p>}
      {candidates.length > 0 && <div className="domain-options">{candidates.map((candidate) => <article className="domain-option" key={candidate.domainName}><div><strong>{candidate.domainName}</strong><span>Registrar price ${candidate.providerCost} {candidate.currency} / year</span></div><button className="button secondary" onClick={() => getQuote(candidate.domainName)} disabled={working}>Get exact KES quote</button></article>)}</div>}
      {candidates.length === 0 && !working && query && <p className="muted domain-hint">Search for a name to see available extensions configured for this account.</p>}
    </section>

    {quote && <section className="panel domain-checkout">
      <div className="panel-heading"><div><p className="eyebrow">15 MINUTE QUOTE</p><h2>{quote.domainName}</h2><p className="muted">Review the full amount before requesting payment.</p></div><span className="count-pill">Expires {new Date(quote.expiresAt).toLocaleTimeString()}</span></div>
      <div className="quote-lines"><div><span>Registrar, registry and related charges</span><strong>${quote.providerCostUsd} USD</strong></div><div><span>Lado service fee</span><strong>${quote.ladoFeeUsd} USD</strong></div><div><span>CBK USD/KES rate · {new Date(quote.fxRateDate).toLocaleDateString()}</span><strong>{quote.fxRate}</strong></div><div className="quote-total"><span>Exact M-Pesa total</span><strong>KSh {quote.totalKes.toLocaleString()}</strong></div></div>
      {order ? <div className={`notice ${order.status === "COMPLETED" ? "success" : order.status.includes("FAILED") ? "error" : "success"}`}><strong>{order.status.replaceAll("_", " ")}</strong><p>{order.customerMessage || (order.status === "COMPLETED" ? "Domain registered successfully." : "Check your phone for the M-Pesa prompt. This status updates automatically.")}</p>{order.status === "PAYMENT_REVIEW" && <p>Payment result needs checking. Do not start another payment for this quote.</p>}</div> : <form className="stack-form domain-purchase-form" onSubmit={purchase}>
        <h3>Registrant details</h3><p className="muted">These details are sent to the registrar and encrypted while checkout is pending.</p>
        <label>M-Pesa number<input name="mpesaPhone" placeholder="0712345678" autoComplete="tel" required /></label>
        <div className="forms-grid"><label>First name<input name="firstName" autoComplete="given-name" required /></label><label>Last name<input name="lastName" autoComplete="family-name" required /></label></div>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label><label>Registrant phone<input name="contactPhone" autoComplete="tel" required /></label><label>Street address<input name="address1" autoComplete="street-address" required /></label>
        <div className="forms-grid"><label>City<input name="city" autoComplete="address-level2" required /></label><label>Postal code<input name="postalCode" autoComplete="postal-code" required /></label></div>
        <label>Country code<input name="country" defaultValue="KE" maxLength={2} required /></label>
        <label className="purchase-confirm"><input type="checkbox" required /> I approve the domain purchase for exactly KSh {quote.totalKes.toLocaleString()}.</label>
        <button className="button primary" disabled={working || quoteExpired}>{working ? "Starting payment…" : quoteExpired ? "Quote expired · request a new quote" : "Pay with M-Pesa"}</button>
      </form>}
    </section>}

    <section className="panel">
      <div className="panel-heading"><div><h2>Your domains</h2><p className="muted">Domains registered through Lado in this organization.</p></div><span className="count-pill">{domains.length} domains</span></div>
      {domains.length ? <div className="domain-options">{domains.map((domain) => <article className="domain-option" key={domain.id}><div><strong>{domain.domainName}</strong><span>Registered {new Date(domain.registeredAt).toLocaleDateString()}</span></div><span className="badge active">{domain.status.toLowerCase()}</span></article>)}</div> : <div className="empty-inline"><strong>No domains yet</strong><p className="muted">Search above to find a name for your project.</p></div>}
      <p className="domain-capability-note">DNS records and nameserver controls will appear here when the selected registrar’s domain management API is connected. Current checkout uses Lado’s OpenSRS reseller account.</p>
    </section>
  </div>;
}
