// Painel da equipe: supabase-js completo (auth, from, channel), versão fixa servida pelo próprio site (sem CDN de terceiro).
// Atualizar: esbuild de "export { createClient } from '@supabase/supabase-js'" (--bundle --format=esm --minify) em admin/vendor/.
import { createClient } from './vendor/supabase-js-2.120.0.mjs';
import { SUPABASE_URL, SUPABASE_KEY } from '../js/config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
