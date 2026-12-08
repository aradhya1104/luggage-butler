// Prices come from the admin-managed luggage_prices table; never trust the browser's amount.
// deno-lint-ignore no-explicit-any
export async function resolveLuggagePrice(client: any, option: string | null | undefined, bags: number) {
  const key = option && /^[a-z0-9_]{1,30}$/.test(option) ? option : String(Math.min(Math.max(bags, 1), 4));
  const { data, error } = await client.from("luggage_prices").select("option_key,bags,price,active").eq("option_key", key).maybeSingle();
  if (error || !data || !data.active) return null;
  return { option: data.option_key as string, bags: data.bags as number, amount: data.price as number };
}
