"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

const API_URL = `${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "")}/api/v1`;
const STATIC_ONLY = process.env.NEXT_PUBLIC_STATIC_ONLY === "true";

type User = { id: string; email: string; name: string };
type Organization = {
  id: string;
  name: string;
  slug: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
};
type Project = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED";
};
type ApiError = { message?: string | string[] };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ApiError;
    const message = Array.isArray(body.message)
      ? body.message.join(", ")
      : body.message;
    throw new Error(message || `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [busy, setBusy] = useState(!STATIC_ONLY);
  const [error, setError] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [inviteToken, setInviteToken] = useState("");

  const loadOrganizations = useCallback(async () => {
    const result = await api<Organization[]>("/organizations");
    setOrganizations(result);
    setOrganizationId((current) =>
      result.some((item) => item.id === current) ? current : (result[0]?.id ?? ""),
    );
  }, []);

  const loadProjects = useCallback(async (id: string) => {
    if (!id) {
      setProjects([]);
      return;
    }
    setProjects(await api<Project[]>(`/organizations/${id}/projects`));
  }, []);

  useEffect(() => {
    if (STATIC_ONLY) return;
    let active = true;
    const invitationToken = new URLSearchParams(window.location.hash.slice(1)).get("invite");
    api<User>("/auth/me")
      .then(async (profile) => {
        if (!active) return;
        setUser(profile);
        if (invitationToken) {
          try {
            await api("/organizations/invitations/accept", {
              method: "POST",
              body: JSON.stringify({ token: invitationToken }),
            });
            const url = new URL(window.location.href);
            url.hash = "";
            window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
          } catch (cause) {
            if (active) {
              setError(cause instanceof Error ? cause.message : "Could not accept invitation");
            }
          }
        }
        const result = await api<Organization[]>("/organizations");
        if (!active) return;
        setOrganizations(result);
        setOrganizationId(result[0]?.id ?? "");
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (STATIC_ONLY) return;
    if (!user || !organizationId) return;
    let active = true;
    api<Project[]>(`/organizations/${organizationId}/projects`)
      .then((result) => {
        if (active) setProjects(result);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load projects");
        }
      });
    return () => {
      active = false;
    };
  }, [organizationId, user]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const payload = {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      ...(authMode === "register" ? { name: String(form.get("name") ?? "") } : {}),
    };
    try {
      const result = await api<{ user: User }>(`/auth/${authMode}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setUser(result.user);
      const invitationToken = new URLSearchParams(window.location.hash.slice(1)).get("invite");
      if (invitationToken) {
        await api("/organizations/invitations/accept", {
          method: "POST",
          body: JSON.stringify({ token: invitationToken }),
        });
        const url = new URL(window.location.href);
        url.hash = "";
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      }
      await loadOrganizations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed");
    }
  }

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const formElement = event.currentTarget;
    const name = String(new FormData(formElement).get("name") ?? "");
    try {
      await api("/organizations", { method: "POST", body: JSON.stringify({ name }) });
      formElement.reset();
      await loadOrganizations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create organization");
    }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api(`/organizations/${organizationId}/projects`, {
        method: "POST",
        body: JSON.stringify({
          name: String(form.get("name") ?? ""),
          description: String(form.get("description") ?? ""),
        }),
      });
      formElement.reset();
      await loadProjects(organizationId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create project");
    }
  }

  async function inviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const result = await api<{ token: string }>(
        `/organizations/${organizationId}/invitations`,
        {
          method: "POST",
          body: JSON.stringify({
            email: String(form.get("email") ?? ""),
            role: String(form.get("role") ?? "MEMBER"),
          }),
        },
      );
      setInviteToken(result.token);
      formElement.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create invitation");
    }
  }

  async function toggleProject(project: Project) {
    setError("");
    try {
      await api(`/organizations/${organizationId}/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: project.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE",
        }),
      });
      await loadProjects(organizationId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update project");
    }
  }

  async function signOut() {
    try {
      await api("/auth/logout", { method: "POST" });
      setUser(null);
      setOrganizations([]);
      setProjects([]);
      setOrganizationId("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out");
    }
  }

  if (STATIC_ONLY) return <StaticPreview />;

  if (busy) {
    return <main className="page-shell"><p className="muted">Loading your workspace…</p></main>;
  }

  if (!user) {
    return (
      <main className="auth-shell">
        <div className="brand-lockup"><span className="brand-mark">L</span><span>Lado</span></div>
        <section className="auth-card">
          <p className="eyebrow">BUILD. OWN. LAUNCH.</p>
          <h1>{authMode === "register" ? "Start building with Lado" : "Welcome back"}</h1>
          <p className="muted">Your infrastructure workspace for what you build next.</p>
          {error && <p className="notice error" role="alert">{error}</p>}
          <form className="stack-form" onSubmit={submitAuth}>
            {authMode === "register" && <label>Name<input name="name" autoComplete="name" required minLength={2} maxLength={120} /></label>}
            <label>Email<input name="email" type="email" autoComplete="email" required /></label>
            <label>Password<input name="password" type="password" autoComplete={authMode === "register" ? "new-password" : "current-password"} minLength={12} required /></label>
            <button className="button primary full" type="submit">{authMode === "register" ? "Create account" : "Sign in"}</button>
          </form>
          <button className="text-button" onClick={() => { setError(""); setAuthMode(authMode === "register" ? "login" : "register"); }}>
            {authMode === "register" ? "Already have an account? Sign in" : "New to Lado? Create an account"}
          </button>
        </section>
      </main>
    );
  }

  function StaticPreview() {
    return (
      <main className="static-site" id="top">
        <header className="static-header">
          <a className="brand-lockup" href="#top">
            <span className="brand-mark">L</span>
            <span>Lado</span>
          </a>
          <nav aria-label="Main navigation">
            <a href="#platform">Platform</a>
            <a href="#roadmap">Roadmap</a>
            <a className="static-github" href="https://github.com/TaitaTowett/Lado">
              GitHub <span aria-hidden="true">↗</span>
            </a>
          </nav>
        </header>

        <section className="static-hero">
          <p className="eyebrow">INFRASTRUCTURE FOR WHAT YOU BUILD</p>
          <h1>Build it.<br /><span>Own it. Launch it.</span></h1>
          <p className="static-lede">
            Domains, hosting, and deployment tools for applications built your way.
            One place to take your next idea from code to the open web.
          </p>
          <a className="button primary static-cta" href="#platform">
            Explore the platform <span aria-hidden="true">↓</span>
          </a>
          <div className="static-orbit orbit-one" />
          <div className="static-orbit orbit-two" />
          <div className="static-glow" />
          <div className="static-terminal" aria-label="A preview of a Lado project">
            <div className="terminal-top"><i /><i /><i /><span>lado / project</span></div>
            <div className="terminal-content">
              <span className="terminal-muted">PROJECT</span>
              <strong>your-next-idea</strong>
              <span className="terminal-line"><b>●</b> Ready to launch</span>
              <div className="terminal-domain"><span>↗</span> yourdomain.com</div>
            </div>
          </div>
          <div className="static-scroll-note">DESIGNED FOR BUILDERS <span>↓</span></div>
        </section>

        <section className="static-platform" id="platform">
          <div className="static-section-heading">
            <p className="eyebrow">ONE PLATFORM. YOUR RULES.</p>
            <h2>From first commit<br />to your own domain.</h2>
            <p className="muted">
              Lado is being built as an open infrastructure layer—not another
              platform that locks your work away.
            </p>
          </div>
          <div className="static-feature-grid">
            <article className="static-feature">
              <span className="feature-mark">◇</span>
              <p className="eyebrow">DOMAINS</p>
              <h3>Own your place on the web.</h3>
              <p className="muted">Find, register, and connect domains with clear ownership and control.</p>
              <span className="feature-status">IN DEVELOPMENT</span>
            </article>
            <article className="static-feature">
              <span className="feature-mark violet-mark">▦</span>
              <p className="eyebrow">PROJECTS</p>
              <h3>Keep every build organized.</h3>
              <p className="muted">Bring teams and applications together in one workspace.</p>
              <span className="feature-status available-status">API FOUNDATION IMPLEMENTED</span>
            </article>
            <article className="static-feature">
              <span className="feature-mark amber-mark">↗</span>
              <p className="eyebrow">DEPLOYMENTS</p>
              <h3>Ship without the lock-in.</h3>
              <p className="muted">Deploy from the tools and providers you already trust.</p>
              <span className="feature-status">IN DEVELOPMENT</span>
            </article>
          </div>
        </section>

        <section className="static-roadmap" id="roadmap">
          <div>
            <p className="eyebrow">BUILT IN THE OPEN</p>
            <h2>The foundation<br />comes first.</h2>
          </div>
          <div className="roadmap-details">
            <p className="muted">
              Lado’s account and project APIs are implemented, but this GitHub
              Pages edition is a static preview. Sign-in, invitations, and project
              management are unavailable here until a backend is deployed.
            </p>
            <a href="https://github.com/TaitaTowett/Lado" className="text-button">
              Follow development on GitHub <span aria-hidden="true">→</span>
            </a>
          </div>
        </section>

        <footer className="static-footer">
          <a className="brand-lockup" href="#top">
            <span className="brand-mark">L</span>
            <span>Lado</span>
          </a>
          <span>Build. Own. Launch.</span>
          <a href="https://github.com/TaitaTowett/Lado">Open source on GitHub ↗</a>
        </footer>
      </main>
    );
  }

  const selectedOrganization = organizations.find((item) => item.id === organizationId);
  const canManage = selectedOrganization?.role === "OWNER" || selectedOrganization?.role === "ADMIN";

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand-lockup" href="#"><span className="brand-mark">L</span><span>Lado</span></a>
        <p className="sidebar-label">WORKSPACE</p>
        <nav aria-label="Workspace navigation">
          <a className="nav-item active" href="#projects"><span>▦</span> Projects</a>
          <a className="nav-item disabled" href="#domains" aria-disabled="true"><span>◇</span> Domains <small>SOON</small></a>
          <a className="nav-item disabled" href="#deployments" aria-disabled="true"><span>↗</span> Deployments <small>SOON</small></a>
          <a className="nav-item disabled" href="#settings" aria-disabled="true"><span>⚙</span> Settings <small>SOON</small></a>
        </nav>
        <div className="sidebar-bottom">
          <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
          <div className="user-meta"><strong>{user.name}</strong><span>{user.email}</span></div>
          <button className="icon-button" onClick={signOut} aria-label="Sign out" title="Sign out">↗</button>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{selectedOrganization?.name ?? "Organizations"}</strong></div>
          <div className="topbar-right"><span className="status-dot" /> Foundation preview <span className="avatar small">{user.name.slice(0, 1).toUpperCase()}</span></div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div><p className="eyebrow">YOUR INFRASTRUCTURE</p><h1>Projects</h1><p className="muted">A clear view of everything you’re building.</p></div>
            {organizations.length > 0 && (
              <label className="org-picker"><span className="sr-only">Organization</span>
                <select value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>
                  {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name} · {organization.role.toLowerCase()}</option>)}
                </select>
              </label>
            )}
          </div>

          {error && <p className="notice error" role="alert">{error}</p>}

          {organizations.length === 0 ? (
            <section className="empty-card">
              <div className="empty-icon">⌂</div>
              <h2>Create your first organization</h2>
              <p className="muted">Organizations keep your projects and collaborators together.</p>
              <form className="inline-form org-form" onSubmit={createOrganization}>
                <label className="sr-only" htmlFor="organization-name">Organization name</label>
                <input id="organization-name" name="name" placeholder="e.g. Acme Studio" minLength={2} maxLength={120} required />
                <button className="button primary" type="submit">Create organization</button>
              </form>
            </section>
          ) : (
            <>
              <div className="stats-grid">
                <article className="stat-card"><span className="stat-icon">▦</span><span className="stat-label">Projects</span><strong>{projects.length}</strong><small>In this organization</small></article>
                <article className="stat-card"><span className="stat-icon violet">◎</span><span className="stat-label">Domains</span><strong>—</strong><small>Coming in Phase 2</small></article>
                <article className="stat-card"><span className="stat-icon amber">↗</span><span className="stat-label">Deployments</span><strong>—</strong><small>Coming in Phase 4</small></article>
              </div>

              <section className="panel" id="projects">
                <div className="panel-heading"><div><h2>All projects</h2><p className="muted">Projects are scoped to your selected organization.</p></div><span className="count-pill">{projects.length} total</span></div>
                {projects.length === 0 ? <div className="empty-inline"><span className="empty-icon small-icon">▦</span><strong>No projects yet</strong><p className="muted">Create a project to give your application a home.</p></div> : (
                  <div className="project-list">
                    {projects.map((project) => <article className="project-row" key={project.id}>
                      <div className="project-symbol">L</div>
                      <div className="project-info"><strong>{project.name}</strong><span>{project.description || `lado.dev/${project.slug}`}</span></div>
                      <span className={`badge ${project.status.toLowerCase()}`}>{project.status.toLowerCase()}</span>
                      {canManage && <button className="text-button row-action" onClick={() => toggleProject(project)}>{project.status === "ACTIVE" ? "Archive" : "Restore"}</button>}
                    </article>)}
                  </div>
                )}
              </section>

              {canManage && <div className="forms-grid">
                <section className="panel"><div className="panel-heading"><div><h2>New project</h2><p className="muted">Create a project in this organization.</p></div></div>
                  <form className="stack-form compact" onSubmit={createProject}>
                    <label>Project name<input name="name" placeholder="My application" minLength={2} maxLength={120} required /></label>
                    <label>Description <span className="optional">Optional</span><input name="description" placeholder="What are you building?" maxLength={500} /></label>
                    <button className="button primary" type="submit">Create project <span>→</span></button>
                  </form>
                </section>
                <section className="panel"><div className="panel-heading"><div><h2>Invite a teammate</h2><p className="muted">Invitation links expire after seven days.</p></div></div>
                  <form className="stack-form compact" onSubmit={inviteMember}>
                    <label>Email address<input name="email" type="email" placeholder="teammate@example.com" required /></label>
                    <label>Role<select name="role" defaultValue="MEMBER"><option value="MEMBER">Member</option><option value="ADMIN">Admin</option></select></label>
                    <button className="button secondary" type="submit">Generate invite link</button>
                    {inviteToken && <p className="notice success">Share this invite link with the teammate. They must use the invited email address: <a href={`/#invite=${encodeURIComponent(inviteToken)}`}>Open invitation</a><code>{inviteToken}</code></p>}
                  </form>
                </section>
              </div>}
            </>
          )}
          <footer className="footer-note">Lado Foundation <span>·</span> Phase 1 of 7 <span>·</span> Domains and deployments are not available yet</footer>
        </div>
      </section>
    </main>
  );
}
