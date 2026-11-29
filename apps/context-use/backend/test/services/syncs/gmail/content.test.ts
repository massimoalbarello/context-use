import { expect, test } from 'bun:test';
import { readableBody } from '#backend/services/syncs/sources/gmail/content.ts';

test('email HTML retains amounts, data tables and useful links while stripping decoration, hidden text and tracking images', () => {
  const result = readableBody({
    html: '<style>bad</style><script>bad()</script><div style="display:none">Hidden preview</div><h1>Invoice</h1><table><tr><th>Item</th><th>Total</th></tr><tr><td>Services</td><td>£120.50</td></tr></table><a href="https://example.com/invoice">View invoice</a><img src="https://tracker.invalid/pixel"><a href="javascript:bad()">Unsafe link</a>',
    plain: '',
    attachments: [],
    previous: [],
  });
  expect(result.body).toContain('### Invoice');
  expect(result.body).toContain('Services');
  expect(result.body).toContain('£120.50');
  expect(result.body).toContain('[View invoice](https://example.com/invoice)');
  expect(result.body).not.toMatch(/tracker|Hidden preview|javascript|bad\(/);
});

test('HTML quote removal preserves new answers inside and outside quoted containers', () => {
  const result = readableBody({
    html: '<p>Answers below.</p><div class="gmail_quote"><div class="gmail_attr">On Nov 1 Alex wrote:</div><blockquote><p>Amount due: £120.50</p><p>I paid it today.</p><p>Subject: Payment confirmation</p><p>When can we meet?</p><p>Tuesday works.</p></blockquote></div><p>Regards, Sam</p>',
    plain: '',
    attachments: [],
    previous: ['Amount due: £120.50\nWhen can we meet?'],
  });
  expect(result.body).toContain('I paid it today.');
  expect(result.body).toContain('Subject: Payment confirmation');
  expect(result.body).toContain('Tuesday works.');
  expect(result.body).not.toContain('Regards, Sam');
  expect(result.body).not.toContain('Amount due');
  expect(result.body).not.toContain('When can we meet');
});

test('line-broken HTML quotes keep inline answers and remove earlier messages', () => {
  const result = readableBody({
    html: '<div class="gmail_quote">Amount due: £120.50<br>Paid today.<br>When can we meet?</div>',
    plain: '',
    attachments: [],
    previous: ['Amount due: £120.50\nWhen can we meet?'],
  });
  expect(result.body).toContain('Paid today.');
  expect(result.body).not.toContain('Amount due');
  expect(result.body).not.toContain('When can we meet');
});

test('plain text remains available when the HTML alternative contains only decoration', () => {
  const result = readableBody({
    html: '<img src="https://example.invalid/pixel">',
    plain: 'Your total is £42.',
    attachments: [],
    previous: [],
  });
  expect(result.body).toBe('Your total is £42.');
});

test('plain-text replies keep inline answers while removing signatures and repeated quotes', () => {
  const result = readableBody({
    html: '',
    plain:
      'Answers below.\n\nOn Nov 1, Alex wrote:\n> R&D budget < £20?\n\nFirst answer.\n\n> Second question?\n\nSecond answer.\n\nRegards,\nSam',
    attachments: [],
    previous: ['R&D budget < £20?\nSecond question?'],
  });
  expect(result.body).toContain('First answer.');
  expect(result.body).toContain('Second answer.');
  expect(result.body).not.toContain('Sam');
  expect(result.body).not.toContain('budget');
  expect(result.body).not.toContain('Alex wrote');
});

test('a described inline chart is available for the header and leaves the prose readable', () => {
  const result = readableBody({
    html: '<p>See the chart.</p><img src="cid:chart" alt="Revenue">',
    plain: '',
    attachments: [{ name: 'chart.png', contentId: 'chart', file: 'open-sync-asset:chart' }],
    previous: [],
  });
  expect(result.body).toBe('See the chart.');
  expect(result.bodyAssets.get('chart')).toBe('Revenue');
});

test('fresh quotations in an initial message retain information absent from the conversation', () => {
  const result = readableBody({
    html: '',
    plain: 'An external quote:\n> Revenue: £123,000\n> Expenses: £48,000',
    attachments: [],
    previous: [],
  });
  expect(result.body).toContain('Revenue: £123,000');
  expect(result.body).toContain('Expenses: £48,000');
});

test('quoted HTML tables already rendered in a previous message do not repeat', () => {
  const html =
    '<table><tr><th>Item</th><th>Total</th></tr><tr><td>Services</td><td>£120.50</td></tr></table>';
  const original = readableBody({ html, plain: '', attachments: [], previous: [] });
  const reply = readableBody({
    html: `<p>Paid.</p><blockquote>${html}</blockquote>`,
    plain: '',
    attachments: [],
    previous: [original.original],
  });
  expect(reply.body).toContain('Paid.');
  expect(reply.body).not.toContain('£120.50');
});

test('short inline answers are not confused with substrings of older words', () => {
  const result = readableBody({
    html: '<p>Answers below.</p><blockquote><p>Was the invoice sent yesterday?</p><p>yes</p></blockquote>',
    plain: '',
    attachments: [],
    previous: ['Was the invoice sent yesterday?'],
  });
  expect(result.body).toContain('yes');
  expect(result.body).not.toContain('yesterday');
});

test('presentation tables lose their layout while nested data tables retain amounts', () => {
  const result = readableBody({
    html: '<table role="presentation"><tr><td><h1>Invoice</h1><table><tr><th>Item</th><th>Total</th></tr><tr><td>Services</td><td>£120.50</td></tr></table></td></tr></table>',
    plain: '',
    attachments: [],
    previous: [],
  });
  expect(result.body).toStartWith('### Invoice');
  expect(result.body.match(/^\|(?:\s*-+\s*\|)+$/gm)).toHaveLength(1);
  expect(result.body).toContain('£120.50');
});

test('new quoted headings keep their meaning alongside information from outside the conversation', () => {
  const result = readableBody({
    html: '',
    plain: 'Additional figures:\n> New budget:\n> Revenue: £123,000',
    attachments: [],
    previous: ['What is the new budget?'],
  });
  expect(result.body).toContain('New budget:');
  expect(result.body).toContain('Revenue: £123,000');
});

test('unmarked newsletter layout tables read as paragraphs, including their nested content', () => {
  const result = readableBody({
    html: '<table><tr><td>&nbsp;</td><td><table><tr><td><p>Your contract expires in 28 days.</p><p><a href="https://example.com/details">Review details</a></p></td></tr></table></td><td>&nbsp;</td></tr></table>',
    plain: '',
    attachments: [],
    previous: [],
  });
  expect(result.body).toBe(
    'Your contract expires in 28 days.\n\n[Review details](https://example.com/details)',
  );
});

test('unmarked inline forwards lose only a complete copied routing block', () => {
  const input = { attachments: [], previous: [] };
  const italian = readableBody({
    ...input,
    html: '<p>Buona giornata!</p><p><b>Da:</b> Office<br><b>Inviato:</b> martedì alle 09:43<br><b>A:</b> Team<br><b>Oggetto:</b> Fattura</p><p>In allegato la fattura.</p>',
    plain: '',
  });
  expect(italian.body).toBe('Buona giornata!\n\nIn allegato la fattura.');
  const plain =
    'From: Office\nSent: Monday\nTo: Team\nCc: Alex\nSubject: Invoice\n\nSubject: keep this line.';
  expect(readableBody({ ...input, html: '', plain }).body).toBe('Subject: keep this line.');
});

test('a delimited signature can precede a postscript or a forwarded email', () => {
  const result = readableBody({
    plain:
      'See invoice.\r\n-- \r\nAlex\r\nBilling Department\r\nP.S. Total is £240.\r\n\r\nFrom: Accounts\r\nThe invoice is attached.\r\nSent from my iPhone',
    html: '',
    attachments: [],
    previous: [],
  });
  expect(result.body).toContain('See invoice.');
  expect(result.body).toContain('P.S. Total is £240.');
  expect(result.body).toContain('The invoice is attached.');
  expect(result.body).not.toMatch(/Alex|Billing Department|Sent from my iPhone/);
  expect(result.signature).toBe('Alex\nBilling Department');
});

test('the plain alternative supplies missing content without duplicating the marked HTML signature', () => {
  const input = {
    html: '<div class="gmail_signature">Alex Accounts</div>',
    previous: [],
    attachments: [],
  };
  expect(readableBody({ ...input, plain: 'Alex Accounts' }).body).toBe('');
  expect(readableBody({ ...input, plain: 'Alex Accounts' }).signature).toBe('Alex Accounts');
  expect(readableBody({ ...input, plain: 'Account balance: £42.' }).body).toBe(
    'Account balance: £42.',
  );
  expect(readableBody({ ...input, plain: 'Account balance: £42.\nAlex Accounts' }).body).toBe(
    'Account balance: £42.',
  );
});

test('only visible, authored signature text is kept across nested wrappers and quoted replies', () => {
  const result = readableBody({
    html: '<p>See the invoice.</p><div id="Signature"><div class="gmail_signature">Alex<br>Accounts<img src="cid:logo"><span hidden>hidden</span></div></div><blockquote><div class="moz-signature">Earlier sender</div></blockquote><div id="divRplyFwdMsg">From: Team</div><div id="x_Signature">Forwarded sender</div>',
    plain: '',
    attachments: [],
    previous: [],
  });
  expect(result.signature).toBe('Alex\nAccounts');
  expect(result.body).not.toMatch(/Accounts|Earlier sender|Forwarded sender|hidden/);
  expect(result.referencedContentIds.has('logo')).toBe(true);
});

test('ordinary dashes, contact details and quoted plain-text delimiters do not mark the sender’s signature', () => {
  const result = readableBody({
    html: '',
    plain: 'Visit our office.\n--\nOpening hours: 9–5\n\nOn Monday, Alex wrote:\n> -- \n> Alex',
    attachments: [],
    previous: [],
  });
  expect(result.body).toContain('Opening hours: 9–5');
  expect(result.signature).toBe('');
});

test('nested Gmail replies drop earlier HTML, localized envelopes and copied inline images', () => {
  const chart = { name: 'chart.png', contentId: 'chart', file: 'open-sync-asset:first' };
  const original = readableBody({
    html: '<p>Meet at Elm Street.</p><img src="cid:chart" alt="Seating plan">',
    plain: 'See the attached plan below.',
    previous: [],
    attachments: [chart],
  });
  const copy =
    '<p>Meet at <a href="https://example.com/map">Elm Street</a>.</p><img src="cid:copy" alt="Seating plan">';
  const copiedChart = { ...chart, contentId: 'copy', file: 'open-sync-asset:reply' };
  const quote = `<div class="gmail_quote"><blockquote>${copy}</blockquote></div>`;
  const reply = readableBody({
    html: `<p>Can we meet Friday?</p>${quote}`,
    plain: '',
    attachments: [copiedChart],
    previous: [original.original],
  });
  expect(reply.body).toBe('Can we meet Friday?');
  expect(reply.bodyAssets.has('copy')).toBe(false);

  const last = readableBody({
    html: `<p>Friday works.</p><img src="cid:copy" alt="Seating plan"><div class="gmail_quote"><blockquote><p>Can we meet Friday?</p><p><b>Da:</b> Alex<br><b>A:</b> Pat<br><b>Cc:</b> Finance</p><p>Il giorno lunedì Alex ha scritto:</p>${quote}</blockquote></div>`,
    plain: '',
    attachments: [copiedChart],
    previous: [original.original, reply.original],
  });
  expect(last.body).toBe('Friday works.');
  expect(last.bodyAssets.has('copy')).toBe(true);
});

test('unprefixed Outlook history is removed while standalone replies and new forwarded details survive', () => {
  const previous = ['Our appointment is Friday.'];
  const envelope =
    '<div id="divRplyFwdMsg"><b>From:</b> Office<br><b>Sent:</b> Monday<br><b>To:</b> Alex<br><b>Subject:</b> Appointment</div>';
  const render = (html: string) =>
    readableBody({ html, plain: '', attachments: [], previous }).body;
  expect(render(`<p>Confirmed.</p>${envelope}<p>Our appointment is Friday.</p>`)).toBe(
    'Confirmed.',
  );
  expect(render('<p>Our appointment is Friday.</p>')).toBe(previous[0]!);
  expect(render(`<p>Confirmed.</p>${envelope}<p>The door code is 456.</p>`)).toContain(
    'The door code is 456.',
  );
});

test('a marked Outlook reply header works across languages and preserves unfamiliar prose', () => {
  const fields =
    '<b>De :</b> Bureau<br><b>Envoyé :</b> lundi<br><b>À :</b> Alex<br><b>Objet :</b> Rendez-vous';
  const render = (html: string) =>
    readableBody({ html, plain: '', attachments: [], previous: ['The venue is available.'] }).body;
  expect(
    render(
      `<p>Confirmed.</p><div id="x_divRplyFwdMsg">${fields}</div><p>The venue is available.</p><p>Deposit: €250.</p>`,
    ),
  ).toBe('Confirmed.\n\nDeposit: €250.');
  expect(render(`<div id="divRplyFwdMsg">${fields}<p><b>Deposit:</b> €250.</p></div>`)).toBe(
    '**Deposit:** €250.',
  );
});

test('a quoted link to a different document survives even when its label is reused', () => {
  const input = { plain: '', attachments: [] };
  const original = readableBody({
    ...input,
    previous: [],
    html: '<a href="https://example.com/one">Invoice</a>',
  });
  const result = readableBody({
    ...input,
    previous: [original.original],
    html: '<p>Correction:</p><blockquote><a href="https://example.com/two">Invoice</a></blockquote>',
  });
  expect(result.body).toContain('[Invoice](https://example.com/two)');
});

test('an image-only quotation with an ambiguous label keeps its own image', () => {
  const input = {
    html: '<blockquote><img src="cid:photo"></blockquote>',
    plain: '',
    previous: ['![](open-sync-asset:first)'],
  };
  const result = readableBody({
    ...input,
    attachments: [{ name: 'photo.png', contentId: 'photo', file: 'open-sync-asset:second' }],
  });
  expect(result.body).toBe('');
  expect(result.bodyAssets.get('photo')).toBe('photo.png');
});

test('an unmarked business signature and boilerplate end at the postscript, including in quoted replies', () => {
  const main = '<p>Offer for 50 guests: €140.00 each.</p><p>Call Tel. 123 to confirm.</p>';
  const signature =
    '<p>A presto !</p><p>Cordialmente</p><p>Alex Example</p><p>Venue<br>Via Example 1<br>Tel. 123<br>Fax 123</p><p>CONFIDENZIALE: Questo messaggio è riservato.</p><p>PRIVACY: Legge 123</p><p>Privo di virus.www.avast.com</p>';
  const html = `${main}${signature}<p>P.S. The deposit is €250.</p><p>Grazie,</p><p>Alex</p>`;
  const input = { attachments: [], plain: '', previous: [] };
  const first = readableBody({ ...input, html });
  expect(first.body).toBe(
    'Offer for 50 guests: €140.00 each.\n\nCall Tel. 123 to confirm.\n\nP.S. The deposit is €250.',
  );
  const reply = readableBody({
    ...input,
    html: `<p>Confirmed.</p><blockquote>${html}</blockquote>`,
    previous: [first.original],
  });
  expect(reply.body).toBe('Confirmed.');
});

test('privacy instructions in the message survive a separate boilerplate notice', () => {
  const result = readableBody({
    html: '',
    previous: [],
    attachments: [],
    plain:
      'Keep the receipt for 10 years.\nPrivacy: send your request by Friday.\nCONFIDENZIALE: Questo messaggio e gli allegati sono riservati.',
  });
  expect(result.body).toBe('Keep the receipt for 10 years.\nPrivacy: send your request by Friday.');
});
