import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

// Runs before every page request (Next 16 calls this "proxy"; it used to be
// "middleware"). Everything except the sign-in/up pages needs a session.
// This is only the front door: the API checks the token on every call anyway.
const isPublic = createRouteMatcher(['/sign-in(.*)', '/sign-up(.*)']);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublic(req)) await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next internals and static files.
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
  ],
};
