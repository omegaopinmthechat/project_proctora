const fs = require('fs');
let code = fs.readFileSync('app/auth/page.tsx', 'utf8');

// Fix the imports manually
code = code.replace(/import \{ useState \} from "react";/, 'import { useState, useEffect, Suspense } from "react";\nimport { useSearchParams } from "next/navigation";');

// Fix the state initialization
code = code.replace(/const \[tab, setTab\] = useState\("signup"\);/, `  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [tab, setTab] = useState(tabParam === 'login' ? 'login' : 'signup');
  
  useEffect(() => {
    if (tabParam === 'login' || tabParam === 'signup') {
      setTab(tabParam);
    }
  }, [tabParam]);`);

// Fix required="" and checked="" globally
code = code.replace(/required=""/g, 'required');
code = code.replace(/checked=""/g, 'defaultChecked');

fs.writeFileSync('app/auth/page.tsx', code);
