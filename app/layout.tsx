import type {Metadata} from "next";
import './globals.css';
export const metadata: Metadata = {title:"Acquire | Investment Intelligence",description:"A smarter workspace for real estate acquisition."};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
