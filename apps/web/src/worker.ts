type AssetFetcher = {
	fetch(request: Request): Promise<Response>;
};

interface Env {
	ASSETS: AssetFetcher;
}

export default {
	fetch(request: Request, env: Env): Response | Promise<Response> {
		return env.ASSETS.fetch(request);
	},
};
