-- 0023: credenciais da Saipos por loja (cada integração app/loja tem idPartner próprio, e o token é por loja).
-- Segredos opcionais no Vault: SAIPOS_ID_PARTNER_<SLUG> e SAIPOS_SECRET_<SLUG>, com o slug da loja em maiúsculas e
-- "_" no lugar de "-" (asa-sul -> SAIPOS_ID_PARTNER_ASA_SUL). Sem eles nada muda: valem os globais.
-- O idPartner próprio só é usado se a loja também tiver o próprio lojas.saipos_cod_store.
--
-- A integracao_segredos() de produção é diferente da do repositório (também devolve VAPID_*). Para não perder nenhuma
-- chave, a definição atual fica intacta com outro nome e a nova só acrescenta as chaves por loja.
do $mig$
begin
  if to_regprocedure('public.integracao_segredos_base()') is null then
    alter function public.integracao_segredos() rename to integracao_segredos_base;
  end if;
end $mig$;
revoke all on function public.integracao_segredos_base() from public, anon, authenticated, service_role;

create or replace function public.integracao_segredos() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(public.integracao_segredos_base()::jsonb, '{}'::jsonb)
    || coalesce((select jsonb_object_agg(v.name, v.decrypted_secret) from vault.decrypted_secrets v
                  where v.name ~ '^SAIPOS_(ID_PARTNER|SECRET)_[A-Z0-9_]+$'), '{}'::jsonb);
$$;
revoke all on function public.integracao_segredos() from public, anon, authenticated;
grant execute on function public.integracao_segredos() to service_role;
