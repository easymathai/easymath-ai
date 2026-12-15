import { NextResponse } from "next/server";
import { readSyllabusTierFromRequest } from "@/lib/syllabus-access";

/** Whether this student can open every chapter. Does not return lesson text. */
export async function GET(request: Request) {
  const tier = await readSyllabusTierFromRequest(request);

  return NextResponse.json(
    {
      tier,
      opensAll: tier === "pro",
    },
    {
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}
