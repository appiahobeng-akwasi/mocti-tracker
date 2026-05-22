// =============================================================================
// Auto-generated types for the mocti-tracker Supabase project.
//
// Source: `mcp__supabase__generate_typescript_types` on 2026-05-19.
// To refresh after a schema change, run the MCP tool again or
//   `supabase gen types typescript --project-id oijfuzxtewsszbuehojo > app/src/lib/database.types.ts`
// using the Supabase CLI. Do not edit by hand.
// =============================================================================

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      alert_log: {
        Row: {
          alert_type: string
          id: string
          payload: Json | null
          sent_at: string
          user_id: string | null
        }
        Insert: {
          alert_type: string
          id?: string
          payload?: Json | null
          sent_at?: string
          user_id?: string | null
        }
        Update: {
          alert_type?: string
          id?: string
          payload?: Json | null
          sent_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alert_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      allowed_emails: {
        Row: {
          created_at: string
          default_workstreams: string[]
          email: string
          full_name: string | null
          note: string | null
          role: string
        }
        Insert: {
          created_at?: string
          default_workstreams?: string[]
          email: string
          full_name?: string | null
          note?: string | null
          role?: string
        }
        Update: {
          created_at?: string
          default_workstreams?: string[]
          email?: string
          full_name?: string | null
          note?: string | null
          role?: string
        }
        Relationships: []
      }
      network_links: {
        Row: {
          created_at: string
          id: string
          source_id: string
          source_type: string
          target_id: string
          target_type: string
        }
        Insert: {
          created_at?: string
          id?: string
          source_id: string
          source_type: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          id?: string
          source_id?: string
          source_type?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      partners: {
        Row: {
          contact_person: string | null
          country: string | null
          created_at: string
          description: string | null
          districts: string[] | null
          drive_folder_url: string | null
          engagement_intensity: string | null
          focus_areas: string[] | null
          funding_size_label: string | null
          funding_size_usd: number | null
          id: string
          is_ta: boolean
          lead: string | null
          location: string | null
          logo_url: string | null
          name: string
          note: string | null
          organization_type: string | null
          project_end_date: string | null
          project_start_date: string | null
          risk_flag: string | null
          size_weight: number
          stage: string | null
          status: string
          updated_at: string
          website: string | null
        }
        Insert: {
          contact_person?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          districts?: string[] | null
          drive_folder_url?: string | null
          engagement_intensity?: string | null
          focus_areas?: string[] | null
          funding_size_label?: string | null
          funding_size_usd?: number | null
          id: string
          is_ta?: boolean
          lead?: string | null
          location?: string | null
          logo_url?: string | null
          name: string
          note?: string | null
          organization_type?: string | null
          project_end_date?: string | null
          project_start_date?: string | null
          risk_flag?: string | null
          size_weight?: number
          stage?: string | null
          status: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          contact_person?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          districts?: string[] | null
          drive_folder_url?: string | null
          engagement_intensity?: string | null
          focus_areas?: string[] | null
          funding_size_label?: string | null
          funding_size_usd?: number | null
          id?: string
          is_ta?: boolean
          lead?: string | null
          location?: string | null
          logo_url?: string | null
          name?: string
          note?: string | null
          organization_type?: string | null
          project_end_date?: string | null
          project_start_date?: string | null
          risk_flag?: string | null
          size_weight?: number
          stage?: string | null
          status?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      partner_mous: {
        Row: {
          amount_usd: number | null
          created_at: string
          created_by: string | null
          document_url: string | null
          end_date: string | null
          id: string
          key_clauses: string | null
          notes: string | null
          partner_id: string
          renewal_date: string | null
          signed_date: string | null
          start_date: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          amount_usd?: number | null
          created_at?: string
          created_by?: string | null
          document_url?: string | null
          end_date?: string | null
          id?: string
          key_clauses?: string | null
          notes?: string | null
          partner_id: string
          renewal_date?: string | null
          signed_date?: string | null
          start_date?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          amount_usd?: number | null
          created_at?: string
          created_by?: string | null
          document_url?: string | null
          end_date?: string | null
          id?: string
          key_clauses?: string | null
          notes?: string | null
          partner_id?: string
          renewal_date?: string | null
          signed_date?: string | null
          start_date?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_mous_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_stakeholders: {
        Row: {
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          partner_id: string
          phone: string | null
          role: string
          title: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          partner_id: string
          phone?: string | null
          role?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          partner_id?: string
          phone?: string | null
          role?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_stakeholders_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_meetings: {
        Row: {
          action_items: string | null
          attendees: string | null
          created_at: string
          id: string
          kind: string
          logged_by: string | null
          occurred_at: string
          outcomes: string | null
          partner_id: string
          summary: string
          updated_at: string
        }
        Insert: {
          action_items?: string | null
          attendees?: string | null
          created_at?: string
          id?: string
          kind?: string
          logged_by?: string | null
          occurred_at?: string
          outcomes?: string | null
          partner_id: string
          summary: string
          updated_at?: string
        }
        Update: {
          action_items?: string | null
          attendees?: string | null
          created_at?: string
          id?: string
          kind?: string
          logged_by?: string | null
          occurred_at?: string
          outcomes?: string | null
          partner_id?: string
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_meetings_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_deliverables: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          notes: string | null
          owed_by: string
          partner_id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          notes?: string | null
          owed_by?: string
          partner_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          notes?: string | null
          owed_by?: string
          partner_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_deliverables_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      pillars: {
        Row: {
          description: string | null
          drive_folder_url: string | null
          id: string
          name: string
          num: string
        }
        Insert: {
          description?: string | null
          drive_folder_url?: string | null
          id: string
          name: string
          num: string
        }
        Update: {
          description?: string | null
          drive_folder_url?: string | null
          id?: string
          name?: string
          num?: string
        }
        Relationships: []
      }
      pipeline_engagements: {
        Row: {
          created_at: string
          drive_folder_url: string | null
          expected_amount_usd: number | null
          expected_close_date: string | null
          id: string
          lead: string | null
          next_action: string | null
          partner_id: string
          probability_pct: number | null
          stage: string
          status: string
          track_or_theme: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          drive_folder_url?: string | null
          expected_amount_usd?: number | null
          expected_close_date?: string | null
          id?: string
          lead?: string | null
          next_action?: string | null
          partner_id: string
          probability_pct?: number | null
          stage: string
          status: string
          track_or_theme: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          drive_folder_url?: string | null
          expected_amount_usd?: number | null
          expected_close_date?: string | null
          id?: string
          lead?: string | null
          next_action?: string | null
          partner_id?: string
          probability_pct?: number | null
          stage?: string
          status?: string
          track_or_theme?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_engagements_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      principal_moments: {
        Row: {
          created_at: string
          date: string
          end_date: string | null
          event_name: string
          id: string
          location: string | null
          notes: string | null
          principal: string
          related_day_ids: string[] | null
          talking_points_status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          date: string
          end_date?: string | null
          event_name: string
          id?: string
          location?: string | null
          notes?: string | null
          principal: string
          related_day_ids?: string[] | null
          talking_points_status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          end_date?: string | null
          event_name?: string
          id?: string
          location?: string | null
          notes?: string | null
          principal?: string
          related_day_ids?: string[] | null
          talking_points_status?: string
          updated_at?: string
        }
        Relationships: []
      }
      profile_workstreams: {
        Row: {
          created_at: string
          pillar_id: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          pillar_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          pillar_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_workstreams_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_workstreams_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          calendar_token: string
          created_at: string
          email: string
          full_name: string | null
          id: string
          onboarded_at: string | null
          role: string
        }
        Insert: {
          calendar_token?: string
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          onboarded_at?: string | null
          role?: string
        }
        Update: {
          calendar_token?: string
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          onboarded_at?: string | null
          role?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          actor_email: string | null
          actor_id: string | null
          created_at: string
          id: string
          new_row: Json | null
          old_row: Json | null
          operation: string
          row_id: string
          table_name: string
        }
        Insert: {
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          id?: string
          new_row?: Json | null
          old_row?: Json | null
          operation: string
          row_id: string
          table_name: string
        }
        Update: {
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          id?: string
          new_row?: Json | null
          old_row?: Json | null
          operation?: string
          row_id?: string
          table_name?: string
        }
        Relationships: []
      }
      recognised_days: {
        Row: {
          assignee_id: string | null
          created_at: string
          date: string
          drive_folder_url: string | null
          id: string
          lead_time_tier: string
          messaging_angle: string | null
          name: string
          notes: string | null
          owner: string | null
          priority: string
          product_formats: string[] | null
          production_status: string
          source: string | null
          updated_at: string
          why_it_matters: string | null
        }
        Insert: {
          assignee_id?: string | null
          created_at?: string
          date: string
          drive_folder_url?: string | null
          id?: string
          lead_time_tier?: string
          messaging_angle?: string | null
          name: string
          notes?: string | null
          owner?: string | null
          priority?: string
          product_formats?: string[] | null
          production_status?: string
          source?: string | null
          updated_at?: string
          why_it_matters?: string | null
        }
        Update: {
          assignee_id?: string | null
          created_at?: string
          date?: string
          drive_folder_url?: string | null
          id?: string
          lead_time_tier?: string
          messaging_angle?: string | null
          name?: string
          notes?: string | null
          owner?: string | null
          priority?: string
          product_formats?: string[] | null
          production_status?: string
          source?: string | null
          updated_at?: string
          why_it_matters?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recognised_days_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      themes: {
        Row: {
          description: string | null
          id: string
          name: string
        }
        Insert: {
          description?: string | null
          id: string
          name: string
        }
        Update: {
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      tracks: {
        Row: {
          description: string | null
          id: string
          name: string
        }
        Insert: {
          description?: string | null
          id: string
          name: string
        }
        Update: {
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      user_email_prefs: {
        Row: {
          created_at: string
          enabled: boolean
          include_activities: boolean
          include_principal_moments: boolean
          include_recognised_days: boolean
          profile_id: string
          tone: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          include_activities?: boolean
          include_principal_moments?: boolean
          include_recognised_days?: boolean
          profile_id: string
          tone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          include_activities?: boolean
          include_principal_moments?: boolean
          include_recognised_days?: boolean
          profile_id?: string
          tone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_email_prefs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      engagement_closures: {
        Row: {
          id: string
          engagement_id: string
          outcome: string
          amount_won_usd: number | null
          closed_at: string
          debrief_summary: string | null
          lessons_learned: string | null
          would_pursue_again: boolean | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          engagement_id: string
          outcome: string
          amount_won_usd?: number | null
          closed_at?: string
          debrief_summary?: string | null
          lessons_learned?: string | null
          would_pursue_again?: boolean | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          engagement_id?: string
          outcome?: string
          amount_won_usd?: number | null
          closed_at?: string
          debrief_summary?: string | null
          lessons_learned?: string | null
          would_pursue_again?: boolean | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      funder_interactions: {
        Row: {
          id: string
          engagement_id: string | null
          partner_id: string | null
          kind: string
          direction: string
          occurred_at: string
          summary: string
          next_action: string | null
          next_action_date: string | null
          logged_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          engagement_id?: string | null
          partner_id?: string | null
          kind?: string
          direction?: string
          occurred_at?: string
          summary: string
          next_action?: string | null
          next_action_date?: string | null
          logged_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          engagement_id?: string | null
          partner_id?: string | null
          kind?: string
          direction?: string
          occurred_at?: string
          summary?: string
          next_action?: string | null
          next_action_date?: string | null
          logged_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      funding_commitments: {
        Row: {
          id: string
          partner_id: string | null
          engagement_id: string | null
          label: string
          amount_usd: number
          status: string
          committed_date: string | null
          received_date: string | null
          notes: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          partner_id?: string | null
          engagement_id?: string | null
          label: string
          amount_usd: number
          status?: string
          committed_date?: string | null
          received_date?: string | null
          notes?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          partner_id?: string | null
          engagement_id?: string | null
          label?: string
          amount_usd?: number
          status?: string
          committed_date?: string | null
          received_date?: string | null
          notes?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      grant_cycles: {
        Row: {
          id: string
          partner_id: string | null
          name: string
          application_open: string | null
          application_close: string
          decision_date: string | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          partner_id?: string | null
          name: string
          application_open?: string | null
          application_close: string
          decision_date?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          partner_id?: string | null
          name?: string
          application_open?: string | null
          application_close?: string
          decision_date?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      outcomes: {
        Row: {
          id: string
          pillar_id: string | null
          title: string
          description: string | null
          metric_unit: string | null
          target_value: number | null
          current_value: number | null
          quarter: string
          status: string
          owner_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          pillar_id?: string | null
          title: string
          description?: string | null
          metric_unit?: string | null
          target_value?: number | null
          current_value?: number | null
          quarter: string
          status?: string
          owner_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          pillar_id?: string | null
          title?: string
          description?: string | null
          metric_unit?: string | null
          target_value?: number | null
          current_value?: number | null
          quarter?: string
          status?: string
          owner_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      risks: {
        Row: {
          id: string
          pillar_id: string | null
          title: string
          description: string | null
          category: string
          severity: string
          likelihood: string
          status: string
          mitigation: string | null
          owner_id: string | null
          target_close_date: string | null
          closed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          pillar_id?: string | null
          title: string
          description?: string | null
          category?: string
          severity?: string
          likelihood?: string
          status?: string
          mitigation?: string | null
          owner_id?: string | null
          target_close_date?: string | null
          closed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          pillar_id?: string | null
          title?: string
          description?: string | null
          category?: string
          severity?: string
          likelihood?: string
          status?: string
          mitigation?: string | null
          owner_id?: string | null
          target_close_date?: string | null
          closed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      decisions: {
        Row: {
          id: string
          pillar_id: string | null
          title: string
          rationale: string | null
          status: string
          decided_by: string | null
          decision_date: string | null
          urgency: string
          linked_partner_id: string | null
          linked_activity_id: string | null
          tags: string[] | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          pillar_id?: string | null
          title: string
          rationale?: string | null
          status?: string
          decided_by?: string | null
          decision_date?: string | null
          urgency?: string
          linked_partner_id?: string | null
          linked_activity_id?: string | null
          tags?: string[] | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          pillar_id?: string | null
          title?: string
          rationale?: string | null
          status?: string
          decided_by?: string | null
          decision_date?: string | null
          urgency?: string
          linked_partner_id?: string | null
          linked_activity_id?: string | null
          tags?: string[] | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      weekly_highlights: {
        Row: {
          id: string
          pillar_id: string | null
          title: string
          body: string | null
          kind: string
          featured_from: string
          featured_until: string
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          pillar_id?: string | null
          title: string
          body?: string | null
          kind?: string
          featured_from?: string
          featured_until?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          pillar_id?: string | null
          title?: string
          body?: string | null
          kind?: string
          featured_from?: string
          featured_until?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      comms_messages: {
        Row: {
          approved_at: string | null
          body: string | null
          created_at: string
          id: string
          owner_id: string | null
          parent_id: string | null
          pillar_id: string | null
          sort_order: number
          status: string
          tier: string
          title: string
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          body?: string | null
          created_at?: string
          id?: string
          owner_id?: string | null
          parent_id?: string | null
          pillar_id?: string | null
          sort_order?: number
          status?: string
          tier?: string
          title: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          body?: string | null
          created_at?: string
          id?: string
          owner_id?: string | null
          parent_id?: string | null
          pillar_id?: string | null
          sort_order?: number
          status?: string
          tier?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_messages_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "comms_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_messages_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_spokespersons: {
        Row: {
          availability: string | null
          briefing_status: string
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          pillar_ids: string[] | null
          title: string | null
          topics: string[] | null
          updated_at: string
        }
        Insert: {
          availability?: string | null
          briefing_status?: string
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          pillar_ids?: string[] | null
          title?: string | null
          topics?: string[] | null
          updated_at?: string
        }
        Update: {
          availability?: string | null
          briefing_status?: string
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          pillar_ids?: string[] | null
          title?: string | null
          topics?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      comms_press_contacts: {
        Row: {
          beat: string | null
          created_at: string
          email: string | null
          id: string
          last_contacted_at: string | null
          name: string
          next_action: string | null
          notes: string | null
          outlet: string | null
          phone: string | null
          sentiment: string
          updated_at: string
        }
        Insert: {
          beat?: string | null
          created_at?: string
          email?: string | null
          id?: string
          last_contacted_at?: string | null
          name: string
          next_action?: string | null
          notes?: string | null
          outlet?: string | null
          phone?: string | null
          sentiment?: string
          updated_at?: string
        }
        Update: {
          beat?: string | null
          created_at?: string
          email?: string | null
          id?: string
          last_contacted_at?: string | null
          name?: string
          next_action?: string | null
          notes?: string | null
          outlet?: string | null
          phone?: string | null
          sentiment?: string
          updated_at?: string
        }
        Relationships: []
      }
      comms_assets: {
        Row: {
          created_at: string
          drive_url: string | null
          id: string
          kind: string
          last_reviewed_at: string | null
          notes: string | null
          owner_id: string | null
          pillar_id: string | null
          status: string
          title: string
          updated_at: string
          version: string | null
        }
        Insert: {
          created_at?: string
          drive_url?: string | null
          id?: string
          kind?: string
          last_reviewed_at?: string | null
          notes?: string | null
          owner_id?: string | null
          pillar_id?: string | null
          status?: string
          title: string
          updated_at?: string
          version?: string | null
        }
        Update: {
          created_at?: string
          drive_url?: string | null
          id?: string
          kind?: string
          last_reviewed_at?: string | null
          notes?: string | null
          owner_id?: string | null
          pillar_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comms_assets_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_audiences: {
        Row: {
          created_at: string
          description: string | null
          goals: string | null
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          goals?: string | null
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          goals?: string | null
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      comms_audience_messages: {
        Row: {
          audience_id: string
          created_at: string
          framing: string | null
          id: string
          message_id: string
          primary_spokesperson_id: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          audience_id: string
          created_at?: string
          framing?: string | null
          id?: string
          message_id: string
          primary_spokesperson_id?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          audience_id?: string
          created_at?: string
          framing?: string | null
          id?: string
          message_id?: string
          primary_spokesperson_id?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_audience_messages_audience_id_fkey"
            columns: ["audience_id"]
            isOneToOne: false
            referencedRelation: "comms_audiences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_audience_messages_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "comms_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_audience_messages_primary_spokesperson_id_fkey"
            columns: ["primary_spokesperson_id"]
            isOneToOne: false
            referencedRelation: "comms_spokespersons"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_media_mentions: {
        Row: {
          created_at: string
          headline: string
          id: string
          logged_by: string | null
          outlet: string
          published_at: string | null
          reach_estimate: number | null
          related_message_id: string | null
          sentiment: string
          summary: string | null
          updated_at: string
          url: string | null
        }
        Insert: {
          created_at?: string
          headline: string
          id?: string
          logged_by?: string | null
          outlet: string
          published_at?: string | null
          reach_estimate?: number | null
          related_message_id?: string | null
          sentiment?: string
          summary?: string | null
          updated_at?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          headline?: string
          id?: string
          logged_by?: string | null
          outlet?: string
          published_at?: string | null
          reach_estimate?: number | null
          related_message_id?: string | null
          sentiment?: string
          summary?: string | null
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comms_media_mentions_related_message_id_fkey"
            columns: ["related_message_id"]
            isOneToOne: false
            referencedRelation: "comms_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_reach_kpis: {
        Row: {
          created_at: string
          id: string
          metric: string
          notes: string | null
          quarter: string
          target: number | null
          unit: string | null
          updated_at: string
          value: number
        }
        Insert: {
          created_at?: string
          id?: string
          metric: string
          notes?: string | null
          quarter: string
          target?: number | null
          unit?: string | null
          updated_at?: string
          value: number
        }
        Update: {
          created_at?: string
          id?: string
          metric?: string
          notes?: string | null
          quarter?: string
          target?: number | null
          unit?: string | null
          updated_at?: string
          value?: number
        }
        Relationships: []
      }
      workstreams: {
        Row: {
          created_at: string
          drive_folder_url: string | null
          due_date: string | null
          due_label: string | null
          id: string
          note: string | null
          owner: string | null
          pillar_id: string
          sort_order: number
          status: string
          title: string
          track_or_theme: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          drive_folder_url?: string | null
          due_date?: string | null
          due_label?: string | null
          id?: string
          note?: string | null
          owner?: string | null
          pillar_id: string
          sort_order?: number
          status: string
          title: string
          track_or_theme?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          drive_folder_url?: string | null
          due_date?: string | null
          due_label?: string | null
          id?: string
          note?: string | null
          owner?: string | null
          pillar_id?: string
          sort_order?: number
          status?: string
          title?: string
          track_or_theme?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workstreams_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_admin: { Args: { uid?: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
