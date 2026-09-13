"use client";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";

function AuthContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const [tab, setTab] = useState(tabParam === "login" ? "login" : "signup");

  useEffect(() => {
    if (tabParam === "login" || tabParam === "signup") {
      setTab(tabParam);
    }
  }, [tabParam]);
  const [role, setRole] = useState("educator");
  const [showPassword, setShowPassword] = useState(false);
  const [signupPassword, setSignupPassword] = useState("");

  const getPasswordStrength = (pass: string) => {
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

  const getBarColor = (index: number) => {
    if (index >= strength.score) return "bg-surface-container-high";
    if (strength.score <= 1) return "bg-red-500";
    if (strength.score === 2) return "bg-yellow-500";
    return "bg-[#10b981]";
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    alert("Logging in...");
  };

  const handleSignupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    alert("Creating account as " + role + "...");
  };

  return (
    <main className="w-full pt-20 bg-surface min-h-[calc(100vh-20rem)] flex flex-col">
      <div className="flex flex-col w-full">
        {/*  Primary Auth Layout Section  */}
        <section className="w-full py-10 lg:py-16 px-4 sm:px-6 lg:px-12 relative overflow-hidden">
          {/*  Ambient Subtle Watermark Geometry  */}
          <div className="absolute -right-24 -top-24 w-96 h-96 bg-primary-container/20 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute -left-20 bottom-10 w-80 h-80 bg-secondary-container/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="max-w-[1180px] mx-auto">
            {/*  Center Editorial Header  */}
            <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-container/40 border border-primary text-on-surface font-label-sm text-label-sm uppercase tracking-wide">
                <span className="material-symbols-outlined text-body-sm text-primary">
                  verified_user
                </span>
                <span className="">Integrity-First Verification Protocol</span>
              </div>
              <h1 className="font-headline-2xl text-headline-2xl text-on-surface font-normal">
                Fair exams.{" "}
                <span className="italic font-normal text-secondary underline decoration-primary-container decoration-4 underline-offset-4">
                  Brighter futures.
                </span>
              </h1>
              <p className="font-body-lg text-body-lg text-on-surface-variant">
                Empowering educators and students with high-dignity proctoring.
                Zero invasive spyware, zero dystopia.
              </p>
            </div>
            {/*  Split Card Container with Retro-Neobrutalist Depth  */}
            <div className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border-2 border-on-surface shadow-[6px_6px_0px_#1c1a24] bg-surface-container-lowest">
              {/*  Left Banner: Mascot & Editorial Narrative (5 Cols)  */}
              <div className="lg:col-span-5 bg-primary-container p-8 sm:p-10 flex flex-col justify-between relative border-b-2 lg:border-b-0 lg:border-r-2 border-on-surface">
                {/*  Subtle Print Grid Texture Overlay  */}
                <div
                  className="absolute inset-0 opacity-10 pointer-events-none"
                  style={{
                    backgroundImage:
                      "radial-gradient(#1c1a24 1px, transparent 1px)",
                    backgroundSize: "16px 16px",
                  }}
                ></div>
                <div className="relative z-10 space-y-6">
                  {/*  Top Stamp Tag  */}
                  <div className="flex items-center justify-between">
                    <span className="font-label-sm text-label-sm uppercase tracking-widest font-extrabold px-2.5 py-1 bg-surface-container-lowest rounded-md border border-on-surface shadow-[2px_2px_0px_#1c1a24]">
                      Charter Approved
                    </span>
                    <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                      Proctora
                    </span>
                  </div>
                  {/*  Mascot Illustration Card  */}
                  <div className="bg-surface-container-lowest rounded-2xl p-6 border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] text-center transform -rotate-1 hover:rotate-0 transition-transform duration-200">
                    <img
                      className="w-52 h-44 mx-auto object-contain drop-shadow-sm mb-3"
                      data-alt="Hand-drawn whimsical ink-and-watercolor academic mascot character with large round friendly eyes wearing a graduation cap holding an exam sheet and magnifying glass, surrounded by colorful bubbles labeled AI, in vintage editorial cartoon style with clean white backdrop."
                      src="https://lh3.googleusercontent.com/aida-public/AB6AXuAGV8UIBDZEdna_jbeUQVYhmFl2KF0j2ygn-YtXfPwwAV8p4ii2gFRu90V1YHLgLlwtJdYbiGlDgrAJwzFkSQBlLAXXfONMEFJg5fTlAi9T1Kx8wjaGm3dZVgCuJ8-nxHSoV9BOS0Efw2Rsg3tIKpIK7LmO3OLmkR00I5kLV0zDlv6hFEW7jV_5aR_YCOCasMY6aoXK0fu-7w-7qOJLNjm_Yx4ajX9gcXZra9lJJlPI52FaYLklnr_ovw"
                    />
                    <div className="inline-block px-3 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm text-label-sm font-bold border border-secondary">
                      "Exam security without the surveillance nightmare."
                    </div>
                  </div>
                  {/*  Value Highlights  */}
                  <div className="space-y-3.5 pt-2">
                    <div className="flex items-start gap-3 bg-surface-container-lowest/80 p-3 rounded-xl border border-on-surface/20">
                      <span className="material-symbols-outlined text-tertiary text-headline-sm flex-shrink-0">
                        shield_lock
                      </span>
                      <div>
                        <h4 className="font-label-md text-label-md text-on-surface">
                          99.98% AI Cheating Guard
                        </h4>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          Continuous behavioral verification without capturing
                          student biometric databases.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 bg-surface-container-lowest/80 p-3 rounded-xl border border-on-surface/20">
                      <span className="material-symbols-outlined text-secondary text-headline-sm flex-shrink-0">
                        face
                      </span>
                      <div>
                        <h4 className="font-label-md text-label-md text-on-surface">
                          Zero Room Inspection Anxiety
                        </h4>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          Calibrated for natural focus, head movements, and
                          scratch-paper thinking.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 bg-surface-container-lowest/80 p-3 rounded-xl border border-on-surface/20">
                      <span className="material-symbols-outlined text-primary text-headline-sm flex-shrink-0">
                        verified
                      </span>
                      <div>
                        <h4 className="font-label-md text-label-md text-on-surface">
                          FERPA, GDPR &amp; SOC2 Type II
                        </h4>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          Institutional grade encryption protecting student
                          records and academic honour.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
                {/*  Bottom Micro Testimonial  */}
                <div className="relative z-10 pt-6 mt-6 border-t border-on-surface/15 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-secondary text-on-secondary flex items-center justify-center font-bold text-label-lg border border-on-surface shadow-[1px_1px_0px_#1c1a24]">
                    Ω
                  </div>
                  <div className="text-left"></div>
                </div>
              </div>
              {/*  Right Panel: Dual Auth Flow Form (7 Cols)  */}
              <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 bg-surface-container-lowest flex flex-col justify-between">
                <div>
                  {/*  Segmented Tab Switcher (Neobrutalist Pills)  */}
                  <div className="bg-surface-container p-1.5 rounded-full border-2 border-on-surface flex items-center gap-2 max-w-md mx-auto mb-8 shadow-[2px_2px_0px_#1c1a24]">
                    <button
                      className={`flex-1 py-2.5 px-4 rounded-full font-label-md text-label-md transition-all text-center ${tab === "login" ? "bg-[#5003C0] text-on-secondary shadow-[2px_2px_0px_#1c1a24]" : "text-on-surface-variant hover:text-on-surface"}`}
                      id="tab-btn-login"
                      onClick={() => setTab("login")}
                      type="button"
                    >
                      Log In
                    </button>
                    <button
                      className={`flex-1 py-2.5 px-4 rounded-full font-label-md text-label-md transition-all text-center ${tab === "signup" ? "bg-[#5003C0] text-on-secondary shadow-[2px_2px_0px_#1c1a24]" : "text-on-surface-variant hover:text-on-surface"}`}
                      id="tab-btn-signup"
                      onClick={() => setTab("signup")}
                      type="button"
                    >
                      Create Account
                    </button>
                  </div>
                  {/*  ===================== LOGIN FORM =====================  */}
                  <div
                    className={`space-y-6 ${tab === "login" ? "" : "hidden"}`}
                    id="panel-login"
                  >
                    <div className="text-center sm:text-left space-y-1 mb-2">
                      <h2 className="font-headline-md text-headline-md text-on-surface font-semibold">
                        Welcome back, Scholar
                      </h2>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Sign in with your academic credentials or single sign-on
                        portal.
                      </p>
                    </div>
                    {/*  Google OAuth Button  */}
                    <button
                      className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-surface-container-lowest border-2 border-on-surface text-on-surface font-label-md text-label-md shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all"
                      type="button"
                    >
                      <svg
                        className="w-5 h-5 flex-shrink-0"
                        viewBox="0 0 24 24"
                      >
                        <path
                          d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.9C6.2 7.4 8.9 5 12 5z"
                          fill="#EA4335"
                        ></path>
                        <path
                          d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z"
                          fill="#4285F4"
                        ></path>
                        <path
                          d="M5.3 14.7c-.2-.7-.4-1.5-.4-2.4 0-.8.2-1.6.4-2.4L1.6 7c-.8 1.6-1.3 3.4-1.3 5.3 0 2 .5 3.8 1.3 5.4l3.7-3z"
                          fill="#FBBC05"
                        ></path>
                        <path
                          d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5.1L1.6 16.1C3.5 19.9 7.4 23 12 23z"
                          fill="#34A853"
                        ></path>
                      </svg>
                      <span className="">Continue with Google</span>
                    </button>
                    {/*  Divider  */}
                    <div className="relative flex items-center justify-center my-4">
                      <div className="w-full border-t-2 border-dashed border-outline-variant/60"></div>
                      <span className="absolute bg-surface-container-lowest px-4 font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                        or login with email
                      </span>
                    </div>
                    {/*  Input Matrix  */}
                    <form className="space-y-4" onSubmit={handleLoginSubmit}>
                      <div>
                        <label
                          className="block font-label-md text-label-md text-on-surface mb-1.5"
                          htmlFor="login-email"
                        >
                          Institutional or Personal Email
                        </label>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-lg">
                            alternate_email
                          </span>
                          <input
                            className="w-full pl-11 pr-4 py-3 bg-surface border-2 border-on-surface rounded-xl font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24] transition-all"
                            id="login-email"
                            placeholder="alex.vance@stanford.edu"
                            required
                            type="email"
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            className="block font-label-md text-label-md text-on-surface"
                            htmlFor="login-password"
                          >
                            Password
                          </label>
                          <a
                            className="font-label-sm text-label-sm text-secondary hover:underline"
                            href="/"
                          >
                            Forgot password?
                          </a>
                        </div>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-lg">
                            key
                          </span>
                          <input
                            className="w-full pl-11 pr-11 py-3 bg-surface border-2 border-on-surface rounded-xl font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24] transition-all"
                            id="login-password"
                            placeholder="••••••••••••"
                            required
                            type={showPassword ? "text" : "password"}
                          />
                          <button
                            aria-label="Toggle password visibility"
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface flex items-center justify-center p-1"
                            onClick={() => setShowPassword(!showPassword)}
                            type="button"
                          >
                            <span className="material-symbols-outlined text-body-md">
                              {showPassword ? "visibility_off" : "visibility"}
                            </span>
                          </button>
                        </div>
                      </div>
                      {/*  Login Submit CTA  */}
                      <button
                        className="w-full mt-2 py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg text-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2"
                        type="submit"
                      >
                        <span className="">Log In to Proctora Session</span>
                        <span className="material-symbols-outlined text-body-md">
                          arrow_forward
                        </span>
                      </button>
                    </form>
                    {/*  Switch Helper  */}
                    <div className="text-center pt-2">
                      
                    </div>
                  </div>
                  {/*  ===================== SIGNUP FORM =====================  */}
                  <div
                    className={`space-y-6 ${tab === "signup" ? "" : "hidden"}`}
                    id="panel-signup"
                  >
                    <div className="text-center sm:text-left space-y-1 mb-2">
                      <h2 className="font-headline-md text-headline-md text-on-surface font-semibold">
                        Join the Honor Community
                      </h2>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Create your free academic profile to monitor or take
                        integrity-tested assessments.
                      </p>
                    </div>
                    {/*  Google OAuth Button  */}
                    <button
                      className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-surface-container-lowest border-2 border-on-surface text-on-surface font-label-md text-label-md shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all"
                      type="button"
                    >
                      <svg
                        className="w-5 h-5 flex-shrink-0"
                        viewBox="0 0 24 24"
                      >
                        <path
                          d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.9C6.2 7.4 8.9 5 12 5z"
                          fill="#EA4335"
                        ></path>
                        <path
                          d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z"
                          fill="#4285F4"
                        ></path>
                        <path
                          d="M5.3 14.7c-.2-.7-.4-1.5-.4-2.4 0-.8.2-1.6.4-2.4L1.6 7c-.8 1.6-1.3 3.4-1.3 5.3 0 2 .5 3.8 1.3 5.4l3.7-3z"
                          fill="#FBBC05"
                        ></path>
                        <path
                          d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5.1L1.6 16.1C3.5 19.9 7.4 23 12 23z"
                          fill="#34A853"
                        ></path>
                      </svg>
                      <span className="">Quick Sign Up with Google</span>
                    </button>
                    {/*  Divider  */}
                    <div className="relative flex items-center justify-center my-3">
                      <div className="w-full border-t-2 border-dashed border-outline-variant/60"></div>
                      <span className="absolute bg-surface-container-lowest px-4 font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                        or register with email
                      </span>
                    </div>
                    {/*  Role Selector Chips  */}
                    <div className="space-y-2">
                      <label className="block font-label-md text-label-md text-on-surface">
                        Select your academic role
                      </label>
                      <div
                        className="grid grid-cols-2 gap-3"
                        id="role-selector"
                      >
                        <button
                          className={`role-btn py-2.5 px-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all ${role === "educator" ? "border-on-surface bg-primary-container text-on-surface shadow-[2px_2px_0px_#1c1a24]" : "border-outline-variant bg-surface text-on-surface-variant hover:border-on-surface"}`}
                          onClick={() => setRole("educator")}
                          type="button"
                        >
                          <span className="material-symbols-outlined text-body-md">
                            school
                          </span>
                          <span className="">Educator / Faculty</span>
                        </button>
                        <button
                          className={`role-btn py-2.5 px-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all ${role === "student" ? "border-on-surface bg-primary-container text-on-surface shadow-[2px_2px_0px_#1c1a24]" : "border-outline-variant bg-surface text-on-surface-variant hover:border-on-surface"}`}
                          onClick={() => setRole("student")}
                          type="button"
                        >
                          <span className="material-symbols-outlined text-body-md">
                            local_library
                          </span>
                          <span className="">Candidate / Student</span>
                        </button>
                      </div>
                    </div>
                    {/*  Signup Form  */}
                    <form className="space-y-4" onSubmit={handleSignupSubmit}>
                      <div>
                        <label
                          className="block font-label-sm text-label-sm text-on-surface mb-1"
                          htmlFor="signup-name"
                        >
                          Name
                        </label>
                        <input
                          className="w-full px-3.5 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                          id="signup-name"
                          placeholder="Eleanor Rigby"
                          required
                          type="text"
                        />
                      </div>
                      <div>
                        <label
                          className="block font-label-sm text-label-sm text-on-surface mb-1"
                          htmlFor="signup-email"
                        >
                          Academic Email
                        </label>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-md">
                            mail
                          </span>
                          <input
                            className="w-full pl-10 pr-4 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                            id="signup-email"
                            placeholder="e.rigby@institution.edu"
                            required
                            type="email"
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            className="block font-label-sm text-label-sm text-on-surface"
                            htmlFor="signup-password"
                          >
                            Password
                          </label>
                          <span className="font-body-sm text-label-sm text-on-surface-variant">
                            Min. 8 characters
                          </span>
                        </div>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-md">
                            lock
                          </span>
                          <input
                            className="w-full pl-10 pr-10 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                            id="signup-password"
                            placeholder="Create a strong passphrase"
                            required
                            type={showPassword ? "text" : "password"}
                            value={signupPassword}
                            onChange={(e) => setSignupPassword(e.target.value)}
                          />
                          <button
                            aria-label="Toggle password visibility"
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface flex items-center justify-center p-1"
                            onClick={() => setShowPassword(!showPassword)}
                            type="button"
                          >
                            <span className="material-symbols-outlined text-body-md">
                              {showPassword ? "visibility_off" : "visibility"}
                            </span>
                          </button>
                        </div>
                        {/*  Strength Meter Mini Indicator  */}
                        <div className="mt-2 flex items-center gap-1.5">
                          <div
                            className={`h-1.5 flex-1 rounded-full ${getBarColor(1)}`}
                          ></div>
                          <div
                            className={`h-1.5 flex-1 rounded-full ${getBarColor(2)}`}
                          ></div>
                          <div
                            className={`h-1.5 flex-1 rounded-full ${getBarColor(3)}`}
                          ></div>
                          <div
                            className={`h-1.5 flex-1 rounded-full ${getBarColor(4)}`}
                          ></div>
                          <span className="font-label-sm text-label-sm text-on-surface font-semibold ml-1 w-12 text-center">
                            {strength.label}
                          </span>
                        </div>
                      </div>
                      {/*  Terms & Honor Code Acceptance  */}
                      <div className="pt-1">
                        <label className="flex items-start gap-2.5 cursor-pointer select-none">
                          <input
                            className="mt-1 w-4 h-4 rounded border-2 border-on-surface accent-[#5003C0] cursor-pointer flex-shrink-0"
                            required
                            type="checkbox"
                          />
                          <span className="font-body-sm text-body-sm text-on-surface-variant">
                            I accept the{" "}
                            <a
                              className="text-secondary underline font-semibold"
                              href="/"
                            >
                              Proctora Academic Dignity Charter
                            </a>
                            ,{" "}
                            <a className="text-secondary underline" href="/">
                              Honor Code
                            </a>
                            , and Student Rights Policy.
                          </span>
                        </label>
                      </div>
                      {/*  Signup CTA Button  */}
                      <button
                        className="w-full mt-2 py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg text-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2"
                        type="submit"
                      >
                        <span className="">Create Free Academic Account</span>
                        <span className="material-symbols-outlined text-body-md">
                          stars
                        </span>
                      </button>
                    </form>
                    {/*  Switch Helper  */}
                    <div className="text-center pt-2">
                      
                    </div>
                  </div>
                </div>
                {/*  Bottom Trust Seals & Security Micro-Footer  */}
                <div className="mt-8 pt-6 border-t border-outline-variant/40 flex flex-wrap items-center justify-between gap-3 text-on-surface-variant font-body-sm text-body-sm">
                  <div className="text-right italic font-body-sm text-body-sm">
                    Zero biometric hoarding.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
        {/*  Inline Script for Interactive Tab Switching and Role Selection  */}
      </div>
    </main>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen pt-20 bg-surface"></div>}>
      <AuthContent />
    </Suspense>
  );
}
