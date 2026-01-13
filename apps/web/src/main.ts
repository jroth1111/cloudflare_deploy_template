const app = document.getElementById("app");
const apiUrl = import.meta.env.VITE_API_URL;
const apiLabel = apiUrl && apiUrl.trim() ? apiUrl : "(missing VITE_API_URL)";

if (!apiUrl || !apiUrl.trim()) {
	console.warn("VITE_API_URL is not set; API calls will fail.");
}

if (app) {
	app.innerHTML = `
		<main style="font-family: system-ui, sans-serif; padding: 32px;">
			<h1>Cloudflare Deploy Template</h1>
			<p>API URL: <strong>${apiLabel}</strong></p>
		</main>
	`;
}
