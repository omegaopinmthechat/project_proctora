const fs = require('fs');

const html = fs.readFileSync('public/stitch_proctored_quiz_platform_landing_page (1)/code.html', 'utf8');

const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
if (!mainMatch) {
  console.log("No main found");
  process.exit(1);
}
let jsx = mainMatch[1];

jsx = jsx.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

jsx = jsx.replace(/class=/g, 'className=');
jsx = jsx.replace(/for=/g, 'htmlFor=');
jsx = jsx.replace(/viewbox=/g, 'viewBox=');
jsx = jsx.replace(/stroke-width=/g, 'strokeWidth=');
jsx = jsx.replace(/stroke-linecap=/g, 'strokeLinecap=');
jsx = jsx.replace(/stroke-dasharray=/g, 'strokeDasharray=');
jsx = jsx.replace(/stroke-dashoffset=/g, 'strokeDashoffset=');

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

jsx = jsx.replace(/onclick="([^"]*)"/g, 'onClick={() => {}}');
jsx = jsx.replace(/onsubmit="([^"]*)"/g, 'onSubmit={(e) => e.preventDefault()}');

jsx = jsx.replace(/<!--([\s\S]*?)-->/g, '{/* $1 */}');

jsx = jsx.replace(/href="#"/g, 'href="/"');

jsx = jsx.replace(/<img([^>]*[^\/])>/g, '<img$1 />');
jsx = jsx.replace(/<input([^>]*[^\/])>/g, '<input$1 />');
jsx = jsx.replace(/<hr([^>]*[^\/])>/g, '<hr$1 />');
jsx = jsx.replace(/<br([^>]*[^\/])>/g, '<br$1 />');

// SVG fixes for react (clip-path -> clipPath, fill-rule -> fillRule, etc.)
jsx = jsx.replace(/clip-path=/g, 'clipPath=');
jsx = jsx.replace(/fill-rule=/g, 'fillRule=');
jsx = jsx.replace(/clip-rule=/g, 'clipRule=');

const out = `"use client";
import { useState } from 'react';

export default function AuthPage() {
  const [tab, setTab] = useState('signup');
  const [role, setRole] = useState('educator');
  const [showPassword, setShowPassword] = useState(false);

  return (
    <main className="w-full pt-20 bg-surface min-h-[calc(100vh-20rem)] flex flex-col">
      ${jsx}
    </main>
  );
}
`;

fs.mkdirSync('app/auth', { recursive: true });
fs.writeFileSync('app/auth/page.tsx', out);
console.log('Auth page conversion complete.');
