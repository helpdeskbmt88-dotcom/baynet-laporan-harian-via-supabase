const fixture = `globalThis.fetch = async (url, options) => {
  if (url !== 'https://api.resend.com/emails') throw new Error('Unexpected fetch');
  const email = JSON.parse(options.body);
  process.send(email);
  return new Response(null, { status: email.text.includes('email.gagal') ? 503 : 200 });
};`;

export const mailFixture = ['--import', 'data:text/javascript,' + encodeURIComponent(fixture)];
export const mailEnv = {
  BAYNET_ORIGIN:'https://baynet.example',
  RESEND_API_KEY:'test-key',
  BAYNET_APPROVAL_FROM:'BAYNET <accounts@baynet.example>',
};

export function approvalFromEmail(email) {
  const link = new URL(email.text.match(/https?:\/\/[^\s]+/)[0]);
  return Object.fromEntries(new URLSearchParams(link.hash.slice(1)));
}
