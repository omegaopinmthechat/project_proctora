const fs = require('fs');

const html = fs.readFileSync('public/stitch_proctored_quiz_platform_landing_page/code.html', 'utf8');

// Extract body contents
const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
if (!bodyMatch) {
  console.log("No body found");
  process.exit(1);
}
let jsx = bodyMatch[1];

// Convert class to className
jsx = jsx.replace(/class=/g, 'className=');

// Convert specific SVG and other attributes
jsx = jsx.replace(/viewbox=/g, 'viewBox=');
jsx = jsx.replace(/stroke-width=/g, 'strokeWidth=');
jsx = jsx.replace(/stroke-linecap=/g, 'strokeLinecap=');
jsx = jsx.replace(/stroke-dasharray=/g, 'strokeDasharray=');
jsx = jsx.replace(/stroke-dashoffset=/g, 'strokeDashoffset=');

// Convert inline styles
jsx = jsx.replace(/style="([^"]*)"/g, (match, p1) => {
  const parts = p1.split(';').map(p => p.trim()).filter(Boolean);
  const styleObj = {};
  for (const part of parts) {
    let [key, value] = part.split(':').map(p => p.trim());
    if (key && value) {
      key = key.replace(/-([a-z])/g, (g) => g[1].toUpperCase());
      value = value.replace(/'/g, '"');
      styleObj[key] = value;
    }
  }
  return `style={{ ${Object.entries(styleObj).map(([k, v]) => `${k}: '${v.replace(/'/g, "\\'")}'`).join(', ')} }}`;
});

// Convert HTML comments to JSX comments
jsx = jsx.replace(/<!--([\s\S]*?)-->/g, '{/* $1 */}');

// The doodle logo replacement
jsx = jsx.replace(/src="https:\/\/lh3\.googleusercontent\.com\/aida\/[^"]+"/g, 'src="/doodle.png"');

const out = `export default function Home() {
  return (
    <div className="bg-surface font-body-md text-on-surface antialiased">
      ${jsx}
    </div>
  );
}
`;

fs.writeFileSync('app/page.tsx', out);
console.log('Conversion complete.');
