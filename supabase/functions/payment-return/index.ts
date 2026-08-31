const STATIC_PAGES_BASE =
  `${Deno.env.get("SUPABASE_URL") ?? ""}/storage/v1/object/public/payment-return-pages`;

type PageKey = "success" | "pending" | "failure";

const STATIC_PAGE_FILES: Record<PageKey, string> = {
  success: "sucesso.svg",
  pending: "pendente.svg",
  failure: "falha.svg",
};

function pageKey(pathname: string): PageKey | null {
  if (pathname.endsWith("/pagamento/sucesso")) return "success";
  if (pathname.endsWith("/pagamento/pendente")) return "pending";
  if (pathname.endsWith("/pagamento/falha")) return "failure";
  return null;
}

Deno.serve((request) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { allow: "GET, HEAD" },
    });
  }

  const key = pageKey(new URL(request.url).pathname);
  if (!key) return new Response("Not Found", { status: 404 });

  return new Response(null, {
    status: 303,
    headers: {
      location: `${STATIC_PAGES_BASE}/${STATIC_PAGE_FILES[key]}`,
      "cache-control": "no-store",
    },
  });
});
