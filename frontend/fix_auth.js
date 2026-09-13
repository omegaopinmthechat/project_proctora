const fs = require('fs');
let code = fs.readFileSync('app/auth/page.tsx', 'utf8');

// fix required=""
code = code.replace(/required=""/g, 'required');

// Update imports
code = code.replace(/import \{ useState \} from 'react';/, "import { useState, useEffect, Suspense } from 'react';\nimport { useSearchParams } from 'next/navigation';");

// Rename AuthPage to AuthContent and update state
code = code.replace(/export default function AuthPage\(\) \{/, 'function AuthContent() {');

// Inject useSearchParams
code = code.replace(/const \[tab, setTab\] = useState\('signup'\);/, `
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [tab, setTab] = useState(tabParam === 'login' ? 'login' : 'signup');
  
  useEffect(() => {
    if (tabParam === 'login' || tabParam === 'signup') {
      setTab(tabParam);
    }
  }, [tabParam]);
`);

// Add new AuthPage default export at the bottom
code += `

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen pt-20 bg-surface"></div>}>
      <AuthContent />
    </Suspense>
  );
}
`;

fs.writeFileSync('app/auth/page.tsx', code);
console.log('Fixed auth page.');
