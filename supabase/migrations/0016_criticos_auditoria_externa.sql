-- 0016: críticos da auditoria de 30/12 (relatório externo).
-- 1.1 a rotina pix-expirar cancelava Pix pago mas ainda não confirmado pela equipe (ou agendado). Pausada.
select cron.unschedule('pix-expirar') where exists (select 1 from cron.job where jobname = 'pix-expirar');

-- 1.2 o painel (authenticated) não conseguia confirmar Pix, reenviar ou cancelar: o trigger chamava
-- saipos_disparar sem permissão. O trigger passa a rodar como dono; saipos_disparar segue fechado ao público.
alter function public.tg_pedidos_saipos_disparar() security definer;
