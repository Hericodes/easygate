import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { clientIp, enforce } from "@/lib/rate-limit";
import { later } from "@/lib/later";
import { sendSupportRequest } from "@/lib/notify";
import { TOPIC_VALUES } from "@/lib/support";


const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter an email we can reply to"),
  topic: z.enum(TOPIC_VALUES),
  reference: z.string().trim().max(60).optional(),
  message: z.string().trim().min(10, "Tell us a bit more (at least a sentence)").max(3000),
});

/** The Help page's contact form. Saved for admins and emailed to the support inbox. */
export async function POST(req: Request) {
  try {
    await enforce(`support-ip:${await clientIp()}`, 5, 3600, "You've sent several messages already. We'll reply soon.");
    const user = await getCurrentUser();
    const data = schema.parse(await req.json());
    const request = await prisma.supportRequest.create({
      data: { ...data, reference: data.reference || null, userId: user?.id ?? null },
    });
    later(() => sendSupportRequest(request.id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
