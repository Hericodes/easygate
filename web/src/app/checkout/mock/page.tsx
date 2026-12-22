import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { avenzEnabled } from "@/lib/avenz";
import { naira } from "@/lib/format";
import MockPayButtons from "@/components/MockPayButtons";
import { ACTIVATION_PREFIX } from "@/lib/activation";

export const dynamic = "force-dynamic";

/** Stand-in for the payment hub's checkout page while developing without the hub. */
export default async function MockCheckout({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string }>;
}) {
  if (process.env.NODE_ENV === "production" || avenzEnabled()) notFound();
  const { reference } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // The N500 free-event fee.
  if (reference?.startsWith(ACTIVATION_PREFIX)) {
    const activation = await prisma.eventActivation.findUnique({ where: { reference }, include: { event: { select: { title: true } } } });
    if (!activation || activation.userId !== user.id) notFound();
    if (activation.status === "PAID") redirect(`/organizer/events/${activation.eventId}?fee=paid`);
    return (
      <div className="mx-auto max-w-md">
        <div className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <strong>Test mode.</strong> Set the <code>AVENZ_*</code> settings in <code>.env</code> to pay through the Avenz Lab payment hub.
        </div>
        <div className="card p-6">
          <p className="text-sm text-muted">Free event submission fee for</p>
          <h1 className="text-xl font-bold">{activation.event.title}</h1>
          <p className="mt-4 text-3xl font-bold">{naira(activation.amountKobo)}</p>
          <MockPayButtons reference={activation.reference} />
        </div>
      </div>
    );
  }

  const order = reference
    ? await prisma.order.findUnique({
        where: { reference },
        include: { event: true, ticketType: true },
      })
    : null;
  if (!order || order.userId !== user.id) notFound();
  if (order.status === "PAID") redirect(`/tickets?ref=${order.reference}`);
  if (order.status !== "PENDING") {
    return (
      <div className="card mx-auto max-w-md p-6 text-center">
        <h1 className="text-xl font-bold">This checkout has closed</h1>
        <p className="mt-2 text-sm text-muted">
          The tickets were held for 15 minutes and have been released. Start again from the event page.
        </p>
        <a href={`/events/${order.event.slug}`} className="btn-primary mt-5">
          Back to the event
        </a>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      <div className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
        <strong>Test mode.</strong> Set the <code>AVENZ_*</code> settings in <code>.env</code> to pay
        through the Avenz Lab payment hub.
      </div>
      <div className="card p-6">
        <p className="text-sm text-muted">You&apos;re paying for</p>
        <h1 className="text-xl font-bold">{order.event.title}</h1>
        <p className="mt-1 text-sm">
          {order.quantity} × {order.ticketType.name}
        </p>
        <p className="mt-4 text-3xl font-bold">{naira(order.amountKobo)}</p>
        <MockPayButtons reference={order.reference} />
      </div>
    </div>
  );
}
