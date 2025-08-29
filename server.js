import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { z } from "zod";
import swaggerUi from "swagger-ui-express";
import YAML from "yamljs";

dotenv.config();
const app = express();

// --- middleware ---
app.use(cors());
app.use(express.json({ limit: "256kb", strict: true }));

// --- swagger (/docs) ---
try {
  const swaggerDoc = YAML.load("./openapi.yaml");
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerDoc));
} catch {
  // If openapi.yaml isn't present locally, just skip docs
}

// ---- validation schema ----
const reqSchema = z.object({
  data: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))
});

// ---- helpers ----
const isNumericString = (s) => /^[+-]?\d+$/.test(s);
const isAlphaString   = (s) => /^[A-Za-z]+$/.test(s);
const isAllSpecial    = (s) => /^[^A-Za-z0-9]+$/.test(s);
const extractAlphaChars = (token) => token.match(/[A-Za-z]/g) ?? [];
const extractSpecialChars = (token) => token.match(/[^A-Za-z0-9]/g) ?? [];
const toAlternatingCaps = (chars) => {
  const rev = [...chars].reverse();
  return rev.map((ch, i) => (i % 2 === 0 ? ch.toUpperCase() : ch.toLowerCase())).join("");
};

// ---- routes ----
app.get("/", (_req, res) => {
  res.json({
    ok: true,
    routes: {
      bfhl: { method: "POST", path: "/bfhl" },
      health: { method: "GET", path: "/healthz" },
      docs: { method: "GET", path: "/docs" }
    }
  });
});

app.get("/healthz", (_req, res) => res.status(200).send("ok"));

app.post("/bfhl", (req, res) => {
  const parsed = reqSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      is_success: false,
      error: "Invalid payload. Expect { data: [...] }"
    });
  }

  const { data } = parsed.data;

  const envName = (process.env.FULL_NAME || "first_last").toLowerCase();
  const envDob  = process.env.DOB_DDMMYYYY || "01012000";
  const email   = process.env.EMAIL || "me@example.com";
  const roll    = process.env.ROLL_NUMBER || "ROLL123";

  const even_numbers = [];
  const odd_numbers = [];
  const alphabets = [];
  const special_characters = [];
  let sumBig = 0n;

  // collect *all* alphabetic characters across tokens (for concat_string)
  const alphaCharsAll = [];

  for (const item of data) {
    const s = String(item);

    // For concat_string, include alpha chars even from mixed tokens
    alphaCharsAll.push(...extractAlphaChars(s));

    if (isNumericString(s)) {
      const lastDigit = Math.abs(parseInt(s[s.length - 1], 10));
      (lastDigit % 2 === 0 ? even_numbers : odd_numbers).push(s);
      try { sumBig += BigInt(s); } catch { /* ignore invalid BigInt */ }
    } else if (isAlphaString(s)) {
      alphabets.push(s.toUpperCase());
    } else {
      if (isAllSpecial(s)) {
        // keep pure special token as-is (e.g., "$", "@#", etc.)
        special_characters.push(s);
      } else {
        // from mixed tokens, only take the special chars
        const specials = extractSpecialChars(s);
        if (specials.length) special_characters.push(...specials);
      }
    }
  }

  const concat_string = toAlternatingCaps(alphaCharsAll);

  return res.status(200).json({
    is_success: true,
    user_id: `${envName}_${envDob}`,
    email,
    roll_number: roll,
    odd_numbers,
    even_numbers,
    alphabets,
    special_characters,
    sum: sumBig.toString(),
    concat_string
  });
});

// --- error fallback (graceful) ---
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ is_success: false, error: "Internal Server Error" });
});

// --- start ---
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`bfhl api listening on :${port}`));
