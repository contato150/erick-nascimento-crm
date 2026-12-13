import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;

  const isPublicRoute =
    path.startsWith('/login') ||
    path.startsWith('/definir-senha') ||
    path.startsWith('/assinar') ||
    path.startsWith('/fechar') ||
    path.startsWith('/aprovar') ||
    path.startsWith('/aprovar-conteudo') ||
    path.startsWith('/cadastro') ||
    path.startsWith('/privacidade') ||
    path.startsWith('/termos') ||
    path.startsWith('/api/recuperar-senha') ||
    path.startsWith('/api/contratos/assinar') ||
    // Páginas públicas do cliente: as rotas validam o token do link.
    path.startsWith('/api/cadastro-cliente') ||
    path.startsWith('/api/conteudo/aprovacao') ||
    // Tarefa diária da Vercel: a rota confere o CRON_SECRET.
    path.startsWith('/api/cron') ||
    path.startsWith('/api/webhooks') ||
    path.startsWith('/api/whatsapp/meta/webhook');

  if (!user && !isPublicRoute) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  if (user && path === '/login') {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)'],
};
