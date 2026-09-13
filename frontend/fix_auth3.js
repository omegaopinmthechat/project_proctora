const fs = require('fs');
let code = fs.readFileSync('app/auth/page.tsx', 'utf8');

// 1. Inject State
const stateInjection = `  const [role, setRole] = useState("educator");
  const [showPassword, setShowPassword] = useState(false);
  const [signupPassword, setSignupPassword] = useState("");
  
  const getPasswordStrength = (pass) => {
    if (!pass) return { score: 0, label: "None" };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (pass.match(/[A-Z]/)) score += 1;
    if (pass.match(/[0-9]/)) score += 1;
    if (pass.match(/[^A-Za-z0-9]/)) score += 1;
    
    if (score <= 1) return { score, label: "Weak" };
    if (score === 2) return { score, label: "Fair" };
    if (score === 3) return { score, label: "Good" };
    return { score, label: "Strong" };
  };

  const strength = getPasswordStrength(signupPassword);
  
  const getBarColor = (index) => {
    if (index >= strength.score) return "bg-surface-container-high";
    if (strength.score <= 1) return "bg-red-500";
    if (strength.score === 2) return "bg-yellow-500";
    return "bg-[#10b981]";
  };

  const handleLoginSubmit = (e) => {
    e.preventDefault();
    alert("Logging in...");
  };

  const handleSignupSubmit = (e) => {
    e.preventDefault();
    alert("Creating account as " + role + "...");
  };`;
code = code.replace(/  const \[role, setRole\] = useState\("educator"\);\n  const \[showPassword, setShowPassword\] = useState\(false\);/, stateInjection);

// 2. Remove Remember Me
const rememberMePattern = /\{\/\*\s*Remember Me Checkbox\s*\*\/\}[\s\S]*?<\/div>\s*\{\/\*\s*Login Submit CTA\s*\*\/\}/i;
code = code.replace(rememberMePattern, '{/*  Login Submit CTA  */}');

// 3. Update Form onSubmits
code = code.replace(/<form\s*className="space-y-4"\s*onSubmit=\{\(e\) => e.preventDefault\(\)\}\s*>/, '<form className="space-y-4" onSubmit={handleLoginSubmit}>');
code = code.replace(/<form\s*className="space-y-4"\s*onSubmit=\{\(e\) => e.preventDefault\(\)\}\s*>/, '<form className="space-y-4" onSubmit={handleSignupSubmit}>'); // matches second occurrence

// 4. Update Role Buttons
const roleBtnEducator = `<button
                          className={\`role-btn py-2.5 px-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all \${role === 'educator' ? 'border-on-surface bg-primary-container text-on-surface shadow-[2px_2px_0px_#1c1a24]' : 'border-outline-variant bg-surface text-on-surface-variant hover:border-on-surface'}\`}
                          onClick={() => setRole('educator')}
                          type="button"
                        >
                          <span className="material-symbols-outlined text-body-md">
                            school
                          </span>
                          <span className="">Educator / Faculty</span>
                        </button>`;
const roleBtnStudent = `<button
                          className={\`role-btn py-2.5 px-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all \${role === 'student' ? 'border-on-surface bg-primary-container text-on-surface shadow-[2px_2px_0px_#1c1a24]' : 'border-outline-variant bg-surface text-on-surface-variant hover:border-on-surface'}\`}
                          onClick={() => setRole('student')}
                          type="button"
                        >
                          <span className="material-symbols-outlined text-body-md">
                            local_library
                          </span>
                          <span className="">Candidate / Student</span>
                        </button>`;
const roleSelectorPattern = /\{\/\*\s*Role Selector Chips\s*\*\/\}[\s\S]*?id="role-selector"\s*>[\s\S]*?<\/button>\s*<\/button>\s*<\/div>\s*<\/div>/i;
// wait, matching all this with regex is tricky. Let's just string-replace the individual buttons since their text content is unique
code = code.replace(/<button\s*className="role-btn[^>]*>[\s\S]*?<span className="">Educator \/ Faculty<\/span>\s*<\/button>/, roleBtnEducator);
code = code.replace(/<button\s*className="role-btn[^>]*>[\s\S]*?<span className="">Candidate \/ Student<\/span>\s*<\/button>/, roleBtnStudent);

// 5. Signup Password onChange and Strength Meter
code = code.replace(/id="signup-password"\s*placeholder="Create a strong passphrase"\s*required\s*type=\{showPassword \? "text" : "password"\}/, 'id="signup-password" placeholder="Create a strong passphrase" required type={showPassword ? "text" : "password"} value={signupPassword} onChange={(e) => setSignupPassword(e.target.value)}');

const strengthMeter = `{/*  Strength Meter Mini Indicator  */}
                        <div className="mt-2 flex items-center gap-1.5">
                          <div className={\`h-1.5 flex-1 rounded-full \${getBarColor(1)}\`}></div>
                          <div className={\`h-1.5 flex-1 rounded-full \${getBarColor(2)}\`}></div>
                          <div className={\`h-1.5 flex-1 rounded-full \${getBarColor(3)}\`}></div>
                          <div className={\`h-1.5 flex-1 rounded-full \${getBarColor(4)}\`}></div>
                          <span className="font-label-sm text-label-sm text-on-surface font-semibold ml-1 w-12 text-center">
                            {strength.label}
                          </span>
                        </div>`;
code = code.replace(/\{\/\*\s*Strength Meter Mini Indicator\s*\*\/\}[\s\S]*?<\/div>\s*<\/div>/, strengthMeter + '\n                      </div>');

fs.writeFileSync('app/auth/page.tsx', code);
