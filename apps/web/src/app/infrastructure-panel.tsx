"use client";

import type { FormEvent } from "react";

export type AgentToken = {
  id: string;
  name: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
};

export type ProviderConnection = {
  provider: "cloudflare";
  connected: boolean;
  accountId?: string;
  updatedAt?: string;
};

type Props = {
  organizationName: string;
  canManage: boolean;
  provider: ProviderConnection | null;
  tokens: AgentToken[];
  newToken: string;
  mcpEndpoint: string;
  busy: boolean;
  onConnectCloudflare: (event: FormEvent<HTMLFormElement>) => void;
  onDisconnectCloudflare: () => void;
  onCreateToken: (event: FormEvent<HTMLFormElement>) => void;
  onRevokeToken: (tokenId: string) => void;
};

export function InfrastructurePanel({
  organizationName,
  canManage,
  provider,
  tokens,
  newToken,
  mcpEndpoint,
  busy,
  onConnectCloudflare,
  onDisconnectCloudflare,
  onCreateToken,
  onRevokeToken,
}: Props) {
  return (
    <div className="infrastructure-stack" id="infrastructure">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Cloudflare connection</h2>
            <p className="muted">
              Provider credentials are encrypted and scoped to{" "}
              {organizationName}.
            </p>
          </div>
          <span
            className={`connection-pill ${provider?.connected ? "connected" : ""}`}
          >
            {provider?.connected ? "Connected" : "Not connected"}
          </span>
        </div>
        {provider?.connected && (
          <p className="provider-account">
            Account <code>{provider.accountId}</code>
            {provider.updatedAt &&
              ` · Updated ${new Date(provider.updatedAt).toLocaleDateString()}`}
          </p>
        )}
        {canManage ? (
          <>
            <form
              className="stack-form compact provider-form"
              onSubmit={onConnectCloudflare}
            >
              <label>
                Cloudflare account ID
                <input
                  name="accountId"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="32-character account ID"
                  minLength={32}
                  maxLength={32}
                  pattern="[a-fA-F0-9]{32}"
                  required
                />
              </label>
              <label>
                Cloudflare API token
                <input
                  name="apiToken"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Token with Cloudflare Pages permissions"
                  minLength={20}
                  maxLength={512}
                  required
                />
              </label>
              <p className="muted provider-help">
                Use a restricted Pages token. Lado never returns the saved
                token. Domain registration uses Lado's separate registrar
                account.
              </p>
              <div className="button-row">
                <button
                  className="button primary"
                  type="submit"
                  disabled={busy}
                >
                  {provider?.connected
                    ? "Replace connection"
                    : "Connect Cloudflare"}
                </button>
                {provider?.connected && (
                  <button
                    className="button secondary"
                    type="button"
                    onClick={onDisconnectCloudflare}
                    disabled={busy}
                  >
                    Disconnect
                  </button>
                )}
              </div>
            </form>
          </>
        ) : (
          <p className="notice">
            Only an organization owner or admin can connect a provider.
          </p>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Connect an AI coding assistant</h2>
            <p className="muted">
              The same MCP endpoint works from any environment that supports
              remote Streamable HTTP MCP.
            </p>
          </div>
          <span className="count-pill">MCP</span>
        </div>
        <div className="mcp-details">
          <label>
            MCP endpoint
            <code>{mcpEndpoint}</code>
          </label>
          <p className="muted">
            Use an agent token as the HTTP bearer token. Enabled tools depend on
            the token scopes. Domain and Pages purchases require explicit user
            approval of the exact KES quote. Domain registration uses Lado's
            OpenSRS account; Pages projects use this organization's connected
            Cloudflare account and its authorized GitHub integration.
          </p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Agent access keys</h2>
            <p className="muted">
              Create a revocable MCP bearer key for Claude, Copilot, or another
              compatible coding agent. Choose the tools it can access below.
            </p>
          </div>
          <span className="count-pill">
            {tokens.filter((token) => !token.revokedAt).length} active
          </span>
        </div>
        {newToken && (
          <div className="notice success token-created" role="status">
            Copy this access key now and save it in your coding agent's secret
            manager. It is shown only once.
            <code>{newToken}</code>
          </div>
        )}
        <form
          className="stack-form compact token-form"
          onSubmit={onCreateToken}
        >
          <label>
            Token name
            <input
              name="name"
              placeholder="e.g. VS Code agent"
              minLength={2}
              maxLength={80}
              required
            />
          </label>
          <fieldset className="scope-fieldset">
            <legend>Permissions</legend>
            <label className="scope-option">
              <input type="checkbox" name="scopes" value="domains:read" />
              <span>
                <strong>Domain lookup</strong>
                <small>
                  Search domains and check live availability and prices.
                </small>
              </span>
            </label>
            <label className="scope-option">
              <input type="checkbox" name="scopes" value="domains:purchase" />
              <span>
                <strong>Domain registration</strong>
                <small>Register domains after explicit price approval.</small>
              </span>
            </label>
            <label className="scope-option">
              <input type="checkbox" name="scopes" value="hosting:read" />
              <span>
                <strong>Hosting read</strong>
                <small>List Cloudflare Pages projects and deployments.</small>
              </span>
            </label>
            <label className="scope-option">
              <input type="checkbox" name="scopes" value="hosting:deploy" />
              <span>
                <strong>Hosting deploy</strong>
                <small>Deploy a branch to an existing Pages project.</small>
              </span>
            </label>
            <label className="scope-option">
              <input type="checkbox" name="scopes" value="hosting:purchase" />
              <span>
                <strong>Pages project purchase</strong>
                <small>
                  Create a Cloudflare Pages free-tier project after exact-price
                  approval and M-Pesa payment. The $2 Lado service fee applies.
                </small>
              </span>
            </label>
          </fieldset>
          <button className="button primary" type="submit" disabled={busy}>
              Create access key
          </button>
        </form>
        <div className="token-list">
          {tokens.length === 0 ? (
            <p className="empty-token-list muted">
              No access keys yet. Create one to connect a coding agent to Lado.
            </p>
          ) : (
            tokens.map((token) => (
              <article className="token-row" key={token.id}>
                <div>
                  <strong>{token.name}</strong>
                  <p>{token.scopes.join(", ")}</p>
                  <small>
                    {token.revokedAt
                      ? "Revoked"
                      : token.expiresAt
                        ? `Expires ${new Date(token.expiresAt).toLocaleDateString()}`
                        : "No expiry"}
                    {token.lastUsedAt &&
                      ` · Last used ${new Date(token.lastUsedAt).toLocaleDateString()}`}
                  </small>
                </div>
                {!token.revokedAt && (
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => onRevokeToken(token.id)}
                    disabled={busy}
                  >
                    Revoke
                  </button>
                )}
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
