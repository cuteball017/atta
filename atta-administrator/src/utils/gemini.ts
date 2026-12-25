export const runtime = "nodejs";

import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY!);

export const gemini = genAI.getGenerativeModel({
  // gemini-2.5-flash: 2~3x faster than 2.5-pro, accuracy adequate for object
  // classification (name/brand/color/feature). Cheaper too.
  model: "gemini-2.5-flash",
});
