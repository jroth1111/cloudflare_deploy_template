import { logger } from "./logger.js";
import { getArgValue } from "./cli.js";

const rawUrl =
	getArgValue("--url") ??
	getArgValue("--base-url") ??
	process.env.API_URL ??
	process.env.APP_URL ??
	process.env.DEPLOY_API_URL ??
	null;

if (!rawUrl) {
	throw new Error(
		"Missing URL. Provide --url or set API_URL/APP_URL/DEPLOY_API_URL.",
	);
}

const pathOverride = getArgValue("--path") ?? "/health";
const timeoutMs = Number(getArgValue("--timeout") ?? "10000");

const targetUrl = (() => {
	const candidate = rawUrl.trim();
	if (!candidate) {
		throw new Error("Provided URL is empty.");
	}
	if (pathOverride && pathOverride !== "/") {
		const base = new URL(candidate);
		base.pathname = pathOverride.startsWith("/")
			? pathOverride
			: `/${pathOverride}`;
		return base.toString();
	}
	return candidate;
})();

logger.info(`Smoke test: ${targetUrl}`);

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), timeoutMs);

try {
	const response = await fetch(targetUrl, {
		method: "GET",
		signal: controller.signal,
		headers: {
			"accept": "application/json",
		},
	});

	if (!response.ok) {
		throw new Error(`Health check failed: ${response.status}`);
	}

	logger.info(`Health check OK (${response.status}).`);
} catch (error) {
	const message = error instanceof Error ? error.message : String(error);
	logger.error(message);
	process.exit(1);
} finally {
	clearTimeout(timeout);
}
