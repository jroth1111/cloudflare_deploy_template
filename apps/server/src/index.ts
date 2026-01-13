import { Hono } from "hono";
import { cors } from "hono/cors";

type Bindings = {
	DB: D1Database;
	CACHE: KVNamespace;
	STORAGE: R2Bucket;
	CORS_ORIGIN?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

app.use(
	"*",
	cors({
		origin: (origin, c) => c.env.CORS_ORIGIN ?? origin ?? "*",
	}),
);

app.get("/health", (c) => c.json({ ok: true }));
app.get("/", (c) => c.json({ message: "Hello from the API Worker" }));

export default app;
