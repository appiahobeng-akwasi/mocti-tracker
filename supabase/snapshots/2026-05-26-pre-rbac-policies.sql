-- ============================================================================
-- Pre-RBAC RLS policy snapshot
-- Captured: 2026-05-26
-- Source: pg_policies where schemaname='public', formatted as CREATE POLICY DDL
--
-- Purpose: rollback artefact for the Phase-2 RLS rewrite. If Phase 2 needs
-- to be reverted, drop the new policies and replay these CREATE POLICY
-- statements (after restoring any DROP'd policies the migration removed).
--
-- Note: these reference the OLD is_admin() body (admin-only). After Phase 1
-- lands, is_admin() will return TRUE for both 'admin' and 'super_admin' —
-- meaning a replay still works (super_admin gets included automatically).
-- ============================================================================

CREATE POLICY "Admins can read alert_log" ON public.alert_log AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());
CREATE POLICY "Admins manage allowed_emails" ON public.allowed_emails AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Admins can read audit_log" ON public.audit_log AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());
CREATE POLICY chat_channel_members_select ON public.chat_channel_members AS PERMISSIVE FOR SELECT TO public USING (is_chat_channel_member(channel_id));
CREATE POLICY chat_channel_members_update_own ON public.chat_channel_members AS PERMISSIVE FOR UPDATE TO public USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
CREATE POLICY chat_channels_admin_update ON public.chat_channels AS PERMISSIVE FOR UPDATE TO public USING ((EXISTS ( SELECT 1 FROM profiles WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
CREATE POLICY chat_channels_select_member ON public.chat_channels AS PERMISSIVE FOR SELECT TO public USING (is_chat_channel_member(id));
CREATE POLICY chat_message_reactions_delete_own ON public.chat_message_reactions AS PERMISSIVE FOR DELETE TO public USING ((user_id = auth.uid()));
CREATE POLICY chat_message_reactions_insert_own ON public.chat_message_reactions AS PERMISSIVE FOR INSERT TO public WITH CHECK (((user_id = auth.uid()) AND is_channel_member_for_message(message_id)));
CREATE POLICY chat_message_reactions_select ON public.chat_message_reactions AS PERMISSIVE FOR SELECT TO public USING (is_channel_member_for_message(message_id));
CREATE POLICY chat_messages_insert_member ON public.chat_messages AS PERMISSIVE FOR INSERT TO public WITH CHECK (((sender_id = auth.uid()) AND is_chat_channel_member(channel_id)));
CREATE POLICY chat_messages_select_member ON public.chat_messages AS PERMISSIVE FOR SELECT TO public USING (is_chat_channel_member(channel_id));
CREATE POLICY chat_messages_update_own ON public.chat_messages AS PERMISSIVE FOR UPDATE TO public USING ((sender_id = auth.uid())) WITH CHECK ((sender_id = auth.uid()));
CREATE POLICY "Admins manage comms_assets" ON public.comms_assets AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read comms_assets" ON public.comms_assets AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage comms_audience_messages" ON public.comms_audience_messages AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read comms_audience_messages" ON public.comms_audience_messages AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage comms_audiences" ON public.comms_audiences AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read comms_audiences" ON public.comms_audiences AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage comms_media_mentions" ON public.comms_media_mentions AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read comms_media_mentions" ON public.comms_media_mentions AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage comms_messages" ON public.comms_messages AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read comms_messages" ON public.comms_messages AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage comms_press_contacts" ON public.comms_press_contacts AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read comms_press_contacts" ON public.comms_press_contacts AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage comms_reach_kpis" ON public.comms_reach_kpis AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read comms_reach_kpis" ON public.comms_reach_kpis AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage comms_spokespersons" ON public.comms_spokespersons AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read comms_spokespersons" ON public.comms_spokespersons AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage decisions" ON public.decisions AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read decisions" ON public.decisions AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage engagement_closures" ON public.engagement_closures AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read engagement_closures" ON public.engagement_closures AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage funder_interactions" ON public.funder_interactions AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read funder_interactions" ON public.funder_interactions AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage funding_commitments" ON public.funding_commitments AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read funding_commitments" ON public.funding_commitments AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage grant_cycles" ON public.grant_cycles AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read grant_cycles" ON public.grant_cycles AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write network_links" ON public.network_links AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read network_links" ON public.network_links AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage outcomes" ON public.outcomes AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read outcomes" ON public.outcomes AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage partner_deliverables" ON public.partner_deliverables AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read partner_deliverables" ON public.partner_deliverables AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage partner_meetings" ON public.partner_meetings AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read partner_meetings" ON public.partner_meetings AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage partner_mous" ON public.partner_mous AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read partner_mous" ON public.partner_mous AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage partner_stakeholders" ON public.partner_stakeholders AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read partner_stakeholders" ON public.partner_stakeholders AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write partners" ON public.partners AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read partners" ON public.partners AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write pillars" ON public.pillars AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read pillars" ON public.pillars AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write pipeline_engagements" ON public.pipeline_engagements AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read pipeline_engagements" ON public.pipeline_engagements AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write principal_moments" ON public.principal_moments AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read principal_moments" ON public.principal_moments AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users delete own workstreams" ON public.profile_workstreams AS PERMISSIVE FOR DELETE TO authenticated USING (((profile_id = auth.uid()) OR is_admin()));
CREATE POLICY "Users manage own workstreams" ON public.profile_workstreams AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((profile_id = auth.uid()) OR is_admin()));
CREATE POLICY "Users read own workstreams" ON public.profile_workstreams AS PERMISSIVE FOR SELECT TO authenticated USING (((profile_id = auth.uid()) OR is_admin()));
CREATE POLICY "Admins manage profiles" ON public.profiles AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Users read own profile or admin reads all" ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated USING (((id = auth.uid()) OR is_admin()));
CREATE POLICY "Admins can write recognised_days" ON public.recognised_days AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read recognised_days" ON public.recognised_days AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage risks" ON public.risks AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read risks" ON public.risks AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write themes" ON public.themes AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read themes" ON public.themes AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write tracks" ON public.tracks AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read tracks" ON public.tracks AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users delete own email prefs" ON public.user_email_prefs AS PERMISSIVE FOR DELETE TO authenticated USING (((profile_id = auth.uid()) OR is_admin()));
CREATE POLICY "Users insert own email prefs" ON public.user_email_prefs AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((profile_id = auth.uid()) OR is_admin()));
CREATE POLICY "Users read own email prefs" ON public.user_email_prefs AS PERMISSIVE FOR SELECT TO authenticated USING (((profile_id = auth.uid()) OR is_admin()));
CREATE POLICY "Users update own email prefs" ON public.user_email_prefs AS PERMISSIVE FOR UPDATE TO authenticated USING (((profile_id = auth.uid()) OR is_admin())) WITH CHECK (((profile_id = auth.uid()) OR is_admin()));
CREATE POLICY "Admins manage weekly_highlights" ON public.weekly_highlights AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Read weekly_highlights" ON public.weekly_highlights AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write workstreams" ON public.workstreams AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Authenticated can read workstreams" ON public.workstreams AS PERMISSIVE FOR SELECT TO authenticated USING (true);
