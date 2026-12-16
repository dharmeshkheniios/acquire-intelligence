import {loadEnvConfig} from '@next/env';
loadEnvConfig(process.cwd());
const keys=['NEXT_PUBLIC_FIREBASE_API_KEY','NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN','NEXT_PUBLIC_FIREBASE_PROJECT_ID','NEXT_PUBLIC_FIREBASE_APP_ID'];
for(const k of keys) if(!process.env[k])throw new Error('Missing '+k+'; refusing to deploy local-only mode.');
if(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=='acquire-intelligence-c1f07')throw new Error('Unexpected Firebase project.');
console.log('Firebase config present.');
