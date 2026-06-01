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
      agent_runs: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          kind: string
          record_id: string | null
          source: string
          used_gemini: boolean
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          kind: string
          record_id?: string | null
          source: string
          used_gemini: boolean
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          record_id?: string | null
          source?: string
          used_gemini?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "agent_runs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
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
      api_rate_limits: {
        Row: {
          bucket_key: string
          hit_count: number
          window_started_at: string
        }
        Insert: {
          bucket_key: string
          hit_count?: number
          window_started_at: string
        }
        Update: {
          bucket_key?: string
          hit_count?: number
          window_started_at?: string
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
      chat_channel_members: {
        Row: {
          channel_id: string
          joined_at: string
          last_read_at: string
          user_id: string
        }
        Insert: {
          channel_id: string
          joined_at?: string
          last_read_at?: string
          user_id: string
        }
        Update: {
          channel_id?: string
          joined_at?: string
          last_read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_channel_members_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_channels: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          name: string | null
          pillar_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          name?: string | null
          pillar_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          name?: string | null
          pillar_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_channels_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_message_reactions: {
        Row: {
          created_at: string
          emoji: string
          message_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string
          channel_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          mentions: string[]
          parent_message_id: string | null
          sender_id: string
        }
        Insert: {
          body: string
          channel_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          mentions?: string[]
          parent_message_id?: string | null
          sender_id: string
        }
        Update: {
          body?: string
          channel_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          mentions?: string[]
          parent_message_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          status?: string
          title?: string
          updated_at?: string
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comms_assets_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_assets_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_assets_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_assets_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comms_audience_messages: {
        Row: {
          audience_id: string
          created_at: string
          framing: string | null
          id: string
          message_id: string
          primary_spokesperson_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          {
            foreignKeyName: "comms_audience_messages_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_audience_messages_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          goals?: string | null
          id?: string
          name: string
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          goals?: string | null
          id?: string
          name?: string
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_audiences_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_audiences_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          reach_estimate: number | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          reach_estimate?: number | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          reach_estimate?: number | null
          rejection_reason?: string | null
          related_message_id?: string | null
          sentiment?: string
          summary?: string | null
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comms_media_mentions_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_media_mentions_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_media_mentions_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_media_mentions_related_message_id_fkey"
            columns: ["related_message_id"]
            isOneToOne: false
            referencedRelation: "comms_messages"
            referencedColumns: ["id"]
          },
        ]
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          sort_order?: number
          status?: string
          tier?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_messages_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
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
          {
            foreignKeyName: "comms_messages_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_messages_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          sentiment?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_press_contacts_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_press_contacts_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          quarter: string
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          quarter: string
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          quarter?: string
          rejection_reason?: string | null
          target?: number | null
          unit?: string | null
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "comms_reach_kpis_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_reach_kpis_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          title?: string | null
          topics?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comms_spokespersons_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comms_spokespersons_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      decisions: {
        Row: {
          created_at: string
          created_by: string | null
          decided_by: string | null
          decision_date: string | null
          id: string
          linked_activity_id: string | null
          linked_partner_id: string | null
          pillar_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rationale: string | null
          rejection_reason: string | null
          status: string
          tags: string[] | null
          title: string
          updated_at: string
          urgency: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          decided_by?: string | null
          decision_date?: string | null
          id?: string
          linked_activity_id?: string | null
          linked_partner_id?: string | null
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rationale?: string | null
          rejection_reason?: string | null
          status?: string
          tags?: string[] | null
          title: string
          updated_at?: string
          urgency?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decided_by?: string | null
          decision_date?: string | null
          id?: string
          linked_activity_id?: string | null
          linked_partner_id?: string | null
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rationale?: string | null
          rejection_reason?: string | null
          status?: string
          tags?: string[] | null
          title?: string
          updated_at?: string
          urgency?: string
        }
        Relationships: [
          {
            foreignKeyName: "decisions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_linked_activity_id_fkey"
            columns: ["linked_activity_id"]
            isOneToOne: false
            referencedRelation: "workstreams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_linked_partner_id_fkey"
            columns: ["linked_partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      engagement_closures: {
        Row: {
          amount_won_usd: number | null
          closed_at: string
          created_at: string
          created_by: string | null
          debrief_summary: string | null
          engagement_id: string
          id: string
          lessons_learned: string | null
          outcome: string
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
          updated_at: string
          would_pursue_again: boolean | null
        }
        Insert: {
          amount_won_usd?: number | null
          closed_at?: string
          created_at?: string
          created_by?: string | null
          debrief_summary?: string | null
          engagement_id: string
          id?: string
          lessons_learned?: string | null
          outcome: string
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          updated_at?: string
          would_pursue_again?: boolean | null
        }
        Update: {
          amount_won_usd?: number | null
          closed_at?: string
          created_at?: string
          created_by?: string | null
          debrief_summary?: string | null
          engagement_id?: string
          id?: string
          lessons_learned?: string | null
          outcome?: string
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          updated_at?: string
          would_pursue_again?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "engagement_closures_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "engagement_closures_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: true
            referencedRelation: "pipeline_engagements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "engagement_closures_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "engagement_closures_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      funder_interactions: {
        Row: {
          created_at: string
          direction: string
          engagement_id: string | null
          id: string
          kind: string
          logged_by: string | null
          next_action: string | null
          next_action_date: string | null
          occurred_at: string
          partner_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
          summary: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          direction?: string
          engagement_id?: string | null
          id?: string
          kind?: string
          logged_by?: string | null
          next_action?: string | null
          next_action_date?: string | null
          occurred_at?: string
          partner_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          summary: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          direction?: string
          engagement_id?: string | null
          id?: string
          kind?: string
          logged_by?: string | null
          next_action?: string | null
          next_action_date?: string | null
          occurred_at?: string
          partner_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "funder_interactions_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "pipeline_engagements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funder_interactions_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funder_interactions_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funder_interactions_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funder_interactions_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      funding_commitments: {
        Row: {
          amount_usd: number
          committed_date: string | null
          created_at: string
          created_by: string | null
          engagement_id: string | null
          id: string
          label: string
          notes: string | null
          partner_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          received_date: string | null
          rejection_reason: string | null
          status: string
          updated_at: string
        }
        Insert: {
          amount_usd: number
          committed_date?: string | null
          created_at?: string
          created_by?: string | null
          engagement_id?: string | null
          id?: string
          label: string
          notes?: string | null
          partner_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          received_date?: string | null
          rejection_reason?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_usd?: number
          committed_date?: string | null
          created_at?: string
          created_by?: string | null
          engagement_id?: string | null
          id?: string
          label?: string
          notes?: string | null
          partner_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          received_date?: string | null
          rejection_reason?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "funding_commitments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_commitments_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "pipeline_engagements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_commitments_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_commitments_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_commitments_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      grant_cycles: {
        Row: {
          application_close: string
          application_open: string | null
          created_at: string
          decision_date: string | null
          id: string
          name: string
          notes: string | null
          partner_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
          updated_at: string
        }
        Insert: {
          application_close: string
          application_open?: string | null
          created_at?: string
          decision_date?: string | null
          id?: string
          name: string
          notes?: string | null
          partner_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          updated_at?: string
        }
        Update: {
          application_close?: string
          application_open?: string | null
          created_at?: string
          decision_date?: string | null
          id?: string
          name?: string
          notes?: string | null
          partner_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grant_cycles_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grant_cycles_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grant_cycles_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      minister_blocks: {
        Row: {
          created_at: string
          created_by: string
          end_at: string
          id: string
          label: string
          start_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          end_at: string
          id?: string
          label: string
          start_at: string
        }
        Update: {
          created_at?: string
          created_by?: string
          end_at?: string
          id?: string
          label?: string
          start_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "minister_blocks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      minister_booking_events: {
        Row: {
          action: string
          actor_id: string
          booking_id: string
          created_at: string
          detail: string | null
          id: string
        }
        Insert: {
          action: string
          actor_id: string
          booking_id: string
          created_at?: string
          detail?: string | null
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string
          booking_id?: string
          created_at?: string
          detail?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "minister_booking_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minister_booking_events_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "minister_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minister_booking_events_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "minister_calendar_public"
            referencedColumns: ["id"]
          },
        ]
      }
      minister_bookings: {
        Row: {
          block_id: string | null
          confidential: boolean
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          end_at: string
          engagement_type: string | null
          id: string
          location: string | null
          merged_into: string | null
          notes: string | null
          pre_merge_status: string | null
          purpose: string
          requested_by: string
          start_at: string
          status: string
        }
        Insert: {
          block_id?: string | null
          confidential?: boolean
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          end_at: string
          engagement_type?: string | null
          id?: string
          location?: string | null
          merged_into?: string | null
          notes?: string | null
          pre_merge_status?: string | null
          purpose: string
          requested_by: string
          start_at: string
          status?: string
        }
        Update: {
          block_id?: string | null
          confidential?: boolean
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          end_at?: string
          engagement_type?: string | null
          id?: string
          location?: string | null
          merged_into?: string | null
          notes?: string | null
          pre_merge_status?: string | null
          purpose?: string
          requested_by?: string
          start_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "minister_bookings_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "minister_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minister_bookings_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minister_bookings_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "minister_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minister_bookings_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "minister_calendar_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minister_bookings_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ministry_events: {
        Row: {
          created_at: string
          description: string | null
          end_at: string | null
          id: string
          kind: string
          location: string | null
          pillar_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
          start_at: string
          title: string
          visibility: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          end_at?: string | null
          id?: string
          kind?: string
          location?: string | null
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          start_at: string
          title: string
          visibility?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          end_at?: string | null
          id?: string
          kind?: string
          location?: string | null
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          start_at?: string
          title?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "ministry_events_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ministry_events_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ministry_events_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      network_links: {
        Row: {
          created_at: string
          id: string
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
          source_id: string
          source_type: string
          target_id: string
          target_type: string
        }
        Insert: {
          created_at?: string
          id?: string
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          source_id: string
          source_type: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          id?: string
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          source_id?: string
          source_type?: string
          target_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "network_links_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_links_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      outcomes: {
        Row: {
          created_at: string
          current_value: number | null
          description: string | null
          id: string
          metric_unit: string | null
          owner_id: string | null
          pillar_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          quarter: string
          rejection_reason: string | null
          status: string
          target_value: number | null
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          current_value?: number | null
          description?: string | null
          id?: string
          metric_unit?: string | null
          owner_id?: string | null
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          quarter: string
          rejection_reason?: string | null
          status?: string
          target_value?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          current_value?: number | null
          description?: string | null
          id?: string
          metric_unit?: string | null
          owner_id?: string | null
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          quarter?: string
          rejection_reason?: string | null
          status?: string
          target_value?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outcomes_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outcomes_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outcomes_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outcomes_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_deliverables_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_deliverables_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_deliverables_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_deliverables_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_meetings_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_meetings_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_meetings_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_meetings_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          renewal_date?: string | null
          signed_date?: string | null
          start_date?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_mous_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_mous_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_mous_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_mous_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          {
            foreignKeyName: "partner_stakeholders_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_stakeholders_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          risk_flag?: string | null
          size_weight?: number
          stage?: string | null
          status?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partners_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partners_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          {
            foreignKeyName: "pipeline_engagements_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_engagements_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          related_day_ids?: string[] | null
          talking_points_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "principal_moments_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "principal_moments_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
          manages_minister_calendar: boolean
          onboarded_at: string | null
          role: string
        }
        Insert: {
          calendar_token?: string
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          manages_minister_calendar?: boolean
          onboarded_at?: string | null
          role?: string
        }
        Update: {
          calendar_token?: string
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          manages_minister_calendar?: boolean
          onboarded_at?: string | null
          role?: string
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          {
            foreignKeyName: "recognised_days_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recognised_days_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      risks: {
        Row: {
          category: string
          closed_at: string | null
          created_at: string
          description: string | null
          id: string
          likelihood: string
          mitigation: string | null
          owner_id: string | null
          pillar_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
          severity: string
          status: string
          target_close_date: string | null
          title: string
          updated_at: string
        }
        Insert: {
          category?: string
          closed_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          likelihood?: string
          mitigation?: string | null
          owner_id?: string | null
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          severity?: string
          status?: string
          target_close_date?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          category?: string
          closed_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          likelihood?: string
          mitigation?: string | null
          owner_id?: string | null
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          severity?: string
          status?: string
          target_close_date?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "risks_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_published_by_fkey"
            columns: ["published_by"]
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
          chat_dms_enabled: boolean
          chat_mentions_enabled: boolean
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
          chat_dms_enabled?: boolean
          chat_mentions_enabled?: boolean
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
          chat_dms_enabled?: boolean
          chat_mentions_enabled?: boolean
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
      weekly_highlights: {
        Row: {
          body: string | null
          created_at: string
          created_by: string | null
          featured_from: string
          featured_until: string
          id: string
          kind: string
          pillar_id: string | null
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
          title: string
          updated_at: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          featured_from?: string
          featured_until?: string
          id?: string
          kind?: string
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          featured_from?: string
          featured_until?: string
          id?: string
          kind?: string
          pillar_id?: string | null
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_highlights_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_highlights_pillar_id_fkey"
            columns: ["pillar_id"]
            isOneToOne: false
            referencedRelation: "pillars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_highlights_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_highlights_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
          proposed_by: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          rejection_reason: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          proposed_by?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          rejection_reason?: string | null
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
          {
            foreignKeyName: "workstreams_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workstreams_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      minister_calendar_public: {
        Row: {
          block_id: string | null
          confidential: boolean | null
          end_at: string | null
          engagement_type: string | null
          id: string | null
          start_at: string | null
        }
        Insert: {
          block_id?: string | null
          confidential?: boolean | null
          end_at?: string | null
          engagement_type?: never
          id?: string | null
          start_at?: string | null
        }
        Update: {
          block_id?: string | null
          confidential?: boolean | null
          end_at?: string | null
          engagement_type?: never
          id?: string | null
          start_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "minister_bookings_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "minister_blocks"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      can_edit_workstream: { Args: { p_pillar: string }; Returns: boolean }
      consume_rate_limit: {
        Args: { p_key: string; p_max_hits?: number; p_window_secs?: number }
        Returns: boolean
      }
      gc_rate_limits: { Args: never; Returns: undefined }
      is_admin: { Args: { uid?: string }; Returns: boolean }
      is_channel_member_for_message: {
        Args: { p_message_id: string }
        Returns: boolean
      }
      is_chat_channel_member: {
        Args: { p_channel_id: string }
        Returns: boolean
      }
      is_in_workstream: { Args: { p_pillar: string }; Returns: boolean }
      is_super_admin: { Args: never; Returns: boolean }
      manages_minister_calendar: { Args: never; Returns: boolean }
      mark_channel_read: { Args: { p_channel_id: string }; Returns: undefined }
      start_dm: { Args: { target_user_id: string }; Returns: string }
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
