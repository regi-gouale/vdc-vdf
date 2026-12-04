import type {Metadata,Viewport} from "next";
import {NuqsAdapter} from "nuqs/adapters/next/app";
import {Toaster} from "@/components/ui/toast";
import {TooltipProvider} from "@/components/ui/tooltip";
import {Inter,Montserrat} from "next/font/google";
import "./globals.css";

const inter=Inter({subsets:["latin"],variable:"--font-inter"});
const montserrat=Montserrat({subsets:["latin"],variable:"--font-montserrat"});

export const metadata: Metadata = {title:"VDC / VDF · ICC Lyon",icons:{icon:"/mark.webp"}};
export const viewport:Viewport={initialScale:1,width:"device-width",viewportFit:"cover",interactiveWidget:"resizes-content"};
export default function Layout({children}:{children:React.ReactNode}){
  return <html lang="fr" className={`${inter.variable} ${montserrat.variable}`}><body><TooltipProvider><NuqsAdapter>{children}</NuqsAdapter></TooltipProvider><Toaster/></body></html>;
}
