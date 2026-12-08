import assert from "node:assert/strict";

export const base = new URL(process.env.APP_BASE_URL ?? "http://localhost:3000");
export const mailBase = new URL(process.env.MAILPIT_URL ?? "http://localhost:8025");
export const databaseUrl = process.env.DATABASE_URL ??
  "postgres://household:local-dev-postgres@localhost:5432/household";

export function requireLocalFixtures() {
  for (const url of [base, mailBase, new URL(databaseUrl)]) {
    assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Fixtures require local services");
  }
}

export function session() {
  const cookies = new Map();
  let csrf;
  return {
    async request(path, fields) {
      const url = new URL(path, base);
      assert.equal(url.origin, base.origin);
      const response = await fetch(url, {
        redirect: "manual",
        headers: { Cookie: [...cookies.values()].join("; "), Origin: base.origin },
        body: fields && new URLSearchParams({ ...(csrf && { _csrf: csrf }), ...fields }),
        method: fields ? "POST" : "GET",
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [pair] = cookie.split(";");
        cookies.set(pair.split("=")[0], pair);
      }
      const html = await response.text();
      csrf = html.match(/name="_csrf" value="([^"]+)"/)?.[1] ?? csrf;
      return { status: response.status, location: response.headers.get("location"), html };
    },
  };
}

export async function register(client, email, password, name = "Testmitglied") {
  assert.equal((await client.request("/register")).status, 200);
  const response = await client.request("/register", { email, password, name });
  assert.equal(response.status, 303, response.html);
}

export async function mailLink(email, pathFragment) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(new URL(`/api/v1/search?query=${encodeURIComponent("to:" + email)}`, mailBase));
    assert.equal(response.status, 200);
    for (const { ID } of (await response.json()).messages ?? []) {
      const message = await fetch(new URL(`/api/v1/message/${ID}`, mailBase));
      const { Text } = await message.json();
      const link = Text?.match(/https?:\/\/[^\s]+/g)?.find(url => url.includes(pathFragment));
      if (link) return link;
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.fail(`No mail matching ${pathFragment} was received for ${email}`);
}

export const sampleTask = {
  title: "Bad putzen", description: "Spiegel und Waschbecken", effort_minutes: "30",
  exertion: "3", due_date: "2020-01-02", important: "on",
};
