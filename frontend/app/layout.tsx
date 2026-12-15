import type { Metadata } from "next";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import CookieBanner from "../components/CookieBanner";
import ExamLockGuard from "../components/enforcement/ExamLockGuard";
import "./globals.css";

const REACT_DEVTOOLS_INERT_HOOK_SCRIPT =
  '(function(){try{var p=location.pathname;if(p.indexOf("/exam/")!==0&&p.indexOf("/attempts/")!==0)return;var n=function(){};var h=Object.freeze({isDisabled:true,supportsFiber:true,inject:n,onCommitFiberRoot:n,onCommitFiberUnmount:n,onPostCommitFiberRoot:n,renderers:new Map()});if(!("__REACT_DEVTOOLS_GLOBAL_HOOK__" in window)){Object.defineProperty(window,"__REACT_DEVTOOLS_GLOBAL_HOOK__",{value:h,writable:false,configurable:false});}}catch(e){}})();';

export const metadata: Metadata = {
  title: "Proctora",
  description: "The New Standard in Academic AI & Proctoring",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        {process.env.NODE_ENV === "production" && (
          <script
            dangerouslySetInnerHTML={{ __html: REACT_DEVTOOLS_INERT_HOOK_SCRIPT }}
          />
        )}
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0,0" rel="stylesheet" />
        <link href="https://fonts.googleapis.com" rel="preconnect" />
        <link crossOrigin="anonymous" href="https://fonts.gstatic.com" rel="preconnect" />
        <link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..700&family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap" rel="stylesheet" />
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-surface font-body-md text-on-surface antialiased flex flex-col min-h-screen">
        <Navbar>
          <ExamLockGuard>{children}</ExamLockGuard>
          <Footer />
        </Navbar>
        <CookieBanner />
      </body>
    </html>
  );
}
