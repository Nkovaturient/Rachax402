import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.2,
  integrations: [
    // force: true required because Next.js bundles `ai` — auto-detection won't fire
    Sentry.vercelAIIntegration({ force: true }),
  ],
  enabled: !!process.env.SENTRY_DSN,

  // AI-specific configuration for enhanced agent tracing
  beforeSend(event) {
    // Redact sensitive data from breadcrumbs and event data
    if (event.breadcrumbs) {
      event.breadcrumbs = event.breadcrumbs.map((breadcrumb) => {
        if (breadcrumb.message) {
          // Redact API keys, private keys, and sensitive tokens
          breadcrumb.message = breadcrumb.message
            .replace(/sk-[a-zA-Z0-9]{20,}/g, "[REDACTED_API_KEY]")
            .replace(/0x[a-fA-F0-9]{64}/g, "[REDACTED_PRIVATE_KEY]")
            .replace(/eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g, "[REDACTED_JWT]");
        }
        return breadcrumb;
      });
    }
    return event;
  },

  // Enhanced trace sampling for agent runs
  tracesSampler(samplingContext) {
    const transactionName = samplingContext.transactionContext?.name;

    // Always trace agent runs in production for observability
    if (transactionName?.includes("agent_run") || transactionName?.includes("invoke_agent")) {
      return 1.0;
    }

    // Sample other transactions at lower rate
    return process.env.NODE_ENV === "development" ? 1.0 : 0.2;
  },

  // Tag all events with environment info
  initialScope: {
    tags: {
      service: "rachax402-antiphon",
      deployment: process.env.RAILWAY_ENVIRONMENT || "local",
    },
  },
});
