
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "attachments": {
                  Row: {
                    "band_id": string | null,"created_at": string,"entity_id": string,"entity_type": Database["public"]['Enums']["attachment_entity_type"],"file_name": string,"id": string,"mime_type": string,"owner_user_id": string,"size_bytes": number,"storage_bucket": string,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id"?: string | null,"created_at"?: string,"entity_id": string,"entity_type": Database["public"]['Enums']["attachment_entity_type"],"file_name": string,"id"?: string,"mime_type": string,"owner_user_id": string,"size_bytes": number,"storage_bucket": string,"storage_path": string
                  }
                  Update: {
                    "band_id"?: string | null,"created_at"?: string,"entity_id"?: string,"entity_type"?: Database["public"]['Enums']["attachment_entity_type"],"file_name"?: string,"id"?: string,"mime_type"?: string,"owner_user_id"?: string,"size_bytes"?: number,"storage_bucket"?: string,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_owner_user_id_fkey"
      columns: ["owner_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"band_id": string | null,"created_at": string,"entity_id": string | null,"entity_type": string,"id": string,"metadata": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"band_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type": string,"id"?: string,"metadata"?: NonNullable<Json>
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"band_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string,"id"?: string,"metadata"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_logs_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    }
                  ]
                },"band_invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"band_id": string,"created_at": string,"expires_at": string,"id": string,"invitation_type": Database["public"]['Enums']["invitation_type"],"invited_by": string | null,"invited_email": string | null,"max_uses": number | null,"revoked_at": string | null,"revoked_by": string | null,"status": Database["public"]['Enums']["invitation_status"],"token_hash": string,"updated_at": string,"use_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"band_id": string,"created_at"?: string,"expires_at"?: string,"id"?: string,"invitation_type": Database["public"]['Enums']["invitation_type"],"invited_by"?: string | null,"invited_email"?: string | null,"max_uses"?: number | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"status"?: Database["public"]['Enums']["invitation_status"],"token_hash": string,"updated_at"?: string,"use_count"?: number
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"band_id"?: string,"created_at"?: string,"expires_at"?: string,"id"?: string,"invitation_type"?: Database["public"]['Enums']["invitation_type"],"invited_by"?: string | null,"invited_email"?: string | null,"max_uses"?: number | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"status"?: Database["public"]['Enums']["invitation_status"],"token_hash"?: string,"updated_at"?: string,"use_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "band_invitations_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "band_invitations_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "band_invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "band_invitations_revoked_by_fkey"
      columns: ["revoked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"band_member_instruments": {
                  Row: {
                    "band_id": string,"band_member_id": string,"created_at": string,"id": string,"instrument_name": string,"is_primary": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"band_member_id": string,"created_at"?: string,"id"?: string,"instrument_name": string,"is_primary"?: boolean
                  }
                  Update: {
                    "band_id"?: string,"band_member_id"?: string,"created_at"?: string,"id"?: string,"instrument_name"?: string,"is_primary"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "band_member_instruments_band_id_band_member_id_fkey"
      columns: ["band_id","band_member_id"]
isOneToOne: false
      referencedRelation: "band_members"
      referencedColumns: ["band_id","id"]
    }
                  ]
                },"band_members": {
                  Row: {
                    "band_id": string,"created_at": string,"id": string,"joined_at": string,"left_at": string | null,"musical_roles": (string)[],"removed_by": string | null,"role": Database["public"]['Enums']["band_role"],"status": Database["public"]['Enums']["membership_status"],"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"id"?: string,"joined_at"?: string,"left_at"?: string | null,"musical_roles"?: (string)[],"removed_by"?: string | null,"role"?: Database["public"]['Enums']["band_role"],"status"?: Database["public"]['Enums']["membership_status"],"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"id"?: string,"joined_at"?: string,"left_at"?: string | null,"musical_roles"?: (string)[],"removed_by"?: string | null,"role"?: Database["public"]['Enums']["band_role"],"status"?: Database["public"]['Enums']["membership_status"],"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "band_members_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "band_members_removed_by_fkey"
      columns: ["removed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "band_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"bands": {
                  Row: {
                    "color_hex": string,"created_at": string,"created_by": string | null,"default_rehearsal_location": string | null,"default_time_zone": string,"deleted_at": string | null,"description": string | null,"genres": (string)[],"home_city": string | null,"home_country": string | null,"id": string,"logo_path": string | null,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color_hex": string,"created_at"?: string,"created_by"?: string | null,"default_rehearsal_location"?: string | null,"default_time_zone"?: string,"deleted_at"?: string | null,"description"?: string | null,"genres"?: (string)[],"home_city"?: string | null,"home_country"?: string | null,"id"?: string,"logo_path"?: string | null,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "color_hex"?: string,"created_at"?: string,"created_by"?: string | null,"default_rehearsal_location"?: string | null,"default_time_zone"?: string,"deleted_at"?: string | null,"description"?: string | null,"genres"?: (string)[],"home_city"?: string | null,"home_country"?: string | null,"id"?: string,"logo_path"?: string | null,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bands_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "band_id": string,"conversation_type": Database["public"]['Enums']["conversation_type"],"created_at": string,"event_id": string | null,"id": string,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"conversation_type": Database["public"]['Enums']["conversation_type"],"created_at"?: string,"event_id"?: string | null,"id"?: string,"title"?: string | null
                  }
                  Update: {
                    "band_id"?: string,"conversation_type"?: Database["public"]['Enums']["conversation_type"],"created_at"?: string,"event_id"?: string | null,"id"?: string,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_band_id_event_id_fkey"
      columns: ["band_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "conversations_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    }
                  ]
                },"device_tokens": {
                  Row: {
                    "created_at": string,"device_name": string | null,"expo_push_token": string,"id": string,"is_active": boolean,"last_seen_at": string,"platform": Database["public"]['Enums']["device_platform"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"device_name"?: string | null,"expo_push_token": string,"id"?: string,"is_active"?: boolean,"last_seen_at"?: string,"platform": Database["public"]['Enums']["device_platform"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"device_name"?: string | null,"expo_push_token"?: string,"id"?: string,"is_active"?: boolean,"last_seen_at"?: string,"platform"?: Database["public"]['Enums']["device_platform"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"equipment": {
                  Row: {
                    "brand": string | null,"category": Database["public"]['Enums']["equipment_category"],"color": string | null,"condition": Database["public"]['Enums']["equipment_condition"] | null,"created_at": string,"created_by": string | null,"has_serial_number": boolean,"height_cm": number | null,"id": string,"length_cm": number | null,"model": string | null,"name": string,"notes": string | null,"owner_band_id": string | null,"owner_user_id": string | null,"ownership_type": Database["public"]['Enums']["equipment_ownership_type"],"photo_path": string | null,"quantity": number,"storage_location": string | null,"updated_at": string,"weight_kg": number | null,"width_cm": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "brand"?: string | null,"category"?: Database["public"]['Enums']["equipment_category"],"color"?: string | null,"condition"?: Database["public"]['Enums']["equipment_condition"] | null,"created_at"?: string,"created_by"?: string | null,"has_serial_number"?: boolean,"height_cm"?: number | null,"id"?: string,"length_cm"?: number | null,"model"?: string | null,"name": string,"notes"?: string | null,"owner_band_id"?: string | null,"owner_user_id"?: string | null,"ownership_type": Database["public"]['Enums']["equipment_ownership_type"],"photo_path"?: string | null,"quantity"?: number,"storage_location"?: string | null,"updated_at"?: string,"weight_kg"?: number | null,"width_cm"?: number | null
                  }
                  Update: {
                    "brand"?: string | null,"category"?: Database["public"]['Enums']["equipment_category"],"color"?: string | null,"condition"?: Database["public"]['Enums']["equipment_condition"] | null,"created_at"?: string,"created_by"?: string | null,"has_serial_number"?: boolean,"height_cm"?: number | null,"id"?: string,"length_cm"?: number | null,"model"?: string | null,"name"?: string,"notes"?: string | null,"owner_band_id"?: string | null,"owner_user_id"?: string | null,"ownership_type"?: Database["public"]['Enums']["equipment_ownership_type"],"photo_path"?: string | null,"quantity"?: number,"storage_location"?: string | null,"updated_at"?: string,"weight_kg"?: number | null,"width_cm"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipment_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_owner_band_id_fkey"
      columns: ["owner_band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_owner_user_id_fkey"
      columns: ["owner_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"equipment_band_access": {
                  Row: {
                    "band_id": string,"created_at": string,"equipment_id": string,"granted_by": string | null,"id": string,"revoked_at": string | null,"share_financials": boolean,"share_invoices": boolean,"share_serial_number": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"equipment_id": string,"granted_by"?: string | null,"id"?: string,"revoked_at"?: string | null,"share_financials"?: boolean,"share_invoices"?: boolean,"share_serial_number"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"equipment_id"?: string,"granted_by"?: string | null,"id"?: string,"revoked_at"?: string | null,"share_financials"?: boolean,"share_invoices"?: boolean,"share_serial_number"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipment_band_access_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_band_access_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_band_access_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"equipment_private_details": {
                  Row: {
                    "currency": string | null,"equipment_id": string,"estimated_value": number | null,"invoice_attachment_id": string | null,"purchase_date": string | null,"purchase_price": number | null,"serial_number": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "currency"?: string | null,"equipment_id": string,"estimated_value"?: number | null,"invoice_attachment_id"?: string | null,"purchase_date"?: string | null,"purchase_price"?: number | null,"serial_number"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "currency"?: string | null,"equipment_id"?: string,"estimated_value"?: number | null,"invoice_attachment_id"?: string | null,"purchase_date"?: string | null,"purchase_price"?: number | null,"serial_number"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipment_private_details_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: true
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_private_details_invoice_attachment_id_fkey"
      columns: ["invoice_attachment_id"]
isOneToOne: false
      referencedRelation: "attachments"
      referencedColumns: ["id"]
    }
                  ]
                },"event_equipment": {
                  Row: {
                    "band_id": string,"category_snapshot": Database["public"]['Enums']["equipment_category"],"created_at": string,"equipment_id": string | null,"equipment_name_snapshot": string,"event_id": string,"id": string,"is_packed": boolean,"notes": string | null,"packed_at": string | null,"packed_by": string | null,"quantity_assigned": number,"responsible_user_id": string | null,"revoked_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"category_snapshot": Database["public"]['Enums']["equipment_category"],"created_at"?: string,"equipment_id"?: string | null,"equipment_name_snapshot": string,"event_id": string,"id"?: string,"is_packed"?: boolean,"notes"?: string | null,"packed_at"?: string | null,"packed_by"?: string | null,"quantity_assigned"?: number,"responsible_user_id"?: string | null,"revoked_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "band_id"?: string,"category_snapshot"?: Database["public"]['Enums']["equipment_category"],"created_at"?: string,"equipment_id"?: string | null,"equipment_name_snapshot"?: string,"event_id"?: string,"id"?: string,"is_packed"?: boolean,"notes"?: string | null,"packed_at"?: string | null,"packed_by"?: string | null,"quantity_assigned"?: number,"responsible_user_id"?: string | null,"revoked_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_equipment_band_id_event_id_fkey"
      columns: ["band_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "event_equipment_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_equipment_packed_by_fkey"
      columns: ["packed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_equipment_responsible_user_id_fkey"
      columns: ["responsible_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_participants": {
                  Row: {
                    "band_id": string,"created_at": string,"event_id": string,"id": string,"invited_by": string | null,"is_required": boolean,"rsvp_note": string | null,"rsvp_reset_at": string | null,"rsvp_status": Database["public"]['Enums']["rsvp_status"],"rsvp_updated_at": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"event_id": string,"id"?: string,"invited_by"?: string | null,"is_required"?: boolean,"rsvp_note"?: string | null,"rsvp_reset_at"?: string | null,"rsvp_status"?: Database["public"]['Enums']["rsvp_status"],"rsvp_updated_at"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"event_id"?: string,"id"?: string,"invited_by"?: string | null,"is_required"?: boolean,"rsvp_note"?: string | null,"rsvp_reset_at"?: string | null,"rsvp_status"?: Database["public"]['Enums']["rsvp_status"],"rsvp_updated_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_participants_band_id_event_id_fkey"
      columns: ["band_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "event_participants_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_proposals": {
                  Row: {
                    "band_id": string,"created_at": string,"event_type": Database["public"]['Enums']["event_type"],"id": string,"location_name": string | null,"notes": string | null,"proposed_by": string,"proposed_end_at": string,"proposed_start_at": string,"resulting_event_id": string | null,"resulting_poll_id": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": Database["public"]['Enums']["proposal_status"],"time_zone": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"event_type"?: Database["public"]['Enums']["event_type"],"id"?: string,"location_name"?: string | null,"notes"?: string | null,"proposed_by": string,"proposed_end_at": string,"proposed_start_at": string,"resulting_event_id"?: string | null,"resulting_poll_id"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["proposal_status"],"time_zone"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"event_type"?: Database["public"]['Enums']["event_type"],"id"?: string,"location_name"?: string | null,"notes"?: string | null,"proposed_by"?: string,"proposed_end_at"?: string,"proposed_start_at"?: string,"resulting_event_id"?: string | null,"resulting_poll_id"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["proposal_status"],"time_zone"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_proposals_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_proposals_band_id_resulting_event_id_fkey"
      columns: ["band_id","resulting_event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "event_proposals_proposed_by_fkey"
      columns: ["proposed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_proposals_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fk_event_proposals_poll"
      columns: ["band_id","resulting_poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["band_id","id"]
    }
                  ]
                },"event_reminders": {
                  Row: {
                    "band_id": string,"created_at": string,"event_id": string,"event_version": number,"id": string,"idempotency_key": string,"offset_minutes": number,"scheduled_for": string,"sent_at": string | null,"status": Database["public"]['Enums']["reminder_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"event_id": string,"event_version": number,"id"?: string,"idempotency_key": string,"offset_minutes": number,"scheduled_for": string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["reminder_status"]
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"event_id"?: string,"event_version"?: number,"id"?: string,"idempotency_key"?: string,"offset_minutes"?: number,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["reminder_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_reminders_band_id_event_id_fkey"
      columns: ["band_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["band_id","id"]
    }
                  ]
                },"event_setlists": {
                  Row: {
                    "band_id": string,"event_id": string,"linked_at": string,"linked_by": string | null,"setlist_id": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"event_id": string,"linked_at"?: string,"linked_by"?: string | null,"setlist_id": string,"sort_order"?: number
                  }
                  Update: {
                    "band_id"?: string,"event_id"?: string,"linked_at"?: string,"linked_by"?: string | null,"setlist_id"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_setlists_band_id_event_id_fkey"
      columns: ["band_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "event_setlists_band_id_setlist_id_fkey"
      columns: ["band_id","setlist_id"]
isOneToOne: false
      referencedRelation: "setlists"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "event_setlists_linked_by_fkey"
      columns: ["linked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "band_id": string,"cancelled_at": string | null,"cancelled_by": string | null,"confirmed_at": string | null,"confirmed_by": string | null,"created_at": string,"created_by": string | null,"description": string | null,"end_at": string,"event_type": Database["public"]['Enums']["event_type"],"event_version": number,"id": string,"location_address": string | null,"location_map_url": string | null,"location_name": string | null,"source_poll_id": string | null,"start_at": string,"status": Database["public"]['Enums']["event_status"],"time_zone": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"end_at": string,"event_type"?: Database["public"]['Enums']["event_type"],"event_version"?: number,"id"?: string,"location_address"?: string | null,"location_map_url"?: string | null,"location_name"?: string | null,"source_poll_id"?: string | null,"start_at": string,"status"?: Database["public"]['Enums']["event_status"],"time_zone"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "band_id"?: string,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"end_at"?: string,"event_type"?: Database["public"]['Enums']["event_type"],"event_version"?: number,"id"?: string,"location_address"?: string | null,"location_map_url"?: string | null,"location_name"?: string | null,"source_poll_id"?: string | null,"start_at"?: string,"status"?: Database["public"]['Enums']["event_status"],"time_zone"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_confirmed_by_fkey"
      columns: ["confirmed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fk_events_source_poll"
      columns: ["band_id","source_poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["band_id","id"]
    }
                  ]
                },"message_reactions": {
                  Row: {
                    "band_id": string,"conversation_id": string,"created_at": string,"emoji": string,"message_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"conversation_id": string,"created_at"?: string,"emoji": string,"message_id": string,"user_id": string
                  }
                  Update: {
                    "band_id"?: string,"conversation_id"?: string,"created_at"?: string,"emoji"?: string,"message_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_reactions_band_id_conversation_id_message_id_fkey"
      columns: ["band_id","conversation_id","message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["band_id","conversation_id","id"]
    },{
      foreignKeyName: "message_reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_reads": {
                  Row: {
                    "band_id": string,"conversation_id": string,"last_read_at": string,"last_read_message_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"conversation_id": string,"last_read_at"?: string,"last_read_message_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "band_id"?: string,"conversation_id"?: string,"last_read_at"?: string,"last_read_message_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_reads_band_id_conversation_id_fkey"
      columns: ["band_id","conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "message_reads_band_id_conversation_id_last_read_message_id_fkey"
      columns: ["band_id","conversation_id","last_read_message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["band_id","conversation_id","id"]
    },{
      foreignKeyName: "message_reads_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "band_id": string,"body": string | null,"conversation_id": string,"created_at": string,"deleted_at": string | null,"deleted_by": string | null,"edited_at": string | null,"id": string,"is_pinned": boolean,"pinned_at": string | null,"pinned_by": string | null,"reply_to_message_id": string | null,"sender_id": string | null,"system_entity_id": string | null,"system_entity_type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"body"?: string | null,"conversation_id": string,"created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"edited_at"?: string | null,"id"?: string,"is_pinned"?: boolean,"pinned_at"?: string | null,"pinned_by"?: string | null,"reply_to_message_id"?: string | null,"sender_id"?: string | null,"system_entity_id"?: string | null,"system_entity_type"?: string | null
                  }
                  Update: {
                    "band_id"?: string,"body"?: string | null,"conversation_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"edited_at"?: string | null,"id"?: string,"is_pinned"?: boolean,"pinned_at"?: string | null,"pinned_by"?: string | null,"reply_to_message_id"?: string | null,"sender_id"?: string | null,"system_entity_id"?: string | null,"system_entity_type"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_band_id_conversation_id_fkey"
      columns: ["band_id","conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "messages_band_id_conversation_id_reply_to_message_id_fkey"
      columns: ["band_id","conversation_id","reply_to_message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["band_id","conversation_id","id"]
    },{
      foreignKeyName: "messages_deleted_by_fkey"
      columns: ["deleted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_pinned_by_fkey"
      columns: ["pinned_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_deliveries": {
                  Row: {
                    "attempts": number,"channel": Database["public"]['Enums']["delivery_channel"],"created_at": string,"error_message": string | null,"expo_ticket_id": string | null,"id": string,"next_retry_at": string,"notification_id": string,"sent_at": string | null,"status": Database["public"]['Enums']["delivery_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel": Database["public"]['Enums']["delivery_channel"],"created_at"?: string,"error_message"?: string | null,"expo_ticket_id"?: string | null,"id"?: string,"next_retry_at"?: string,"notification_id": string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["delivery_status"],"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"channel"?: Database["public"]['Enums']["delivery_channel"],"created_at"?: string,"error_message"?: string | null,"expo_ticket_id"?: string | null,"id"?: string,"next_retry_at"?: string,"notification_id"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["delivery_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_deliveries_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_deliveries_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "band_id": string | null,"chat_muted": boolean,"critical_alerts_enabled": boolean,"default_reminder_offsets": (number)[],"equipment_notifications_enabled": boolean,"event_notifications_enabled": boolean,"id": string,"poll_notifications_enabled": boolean,"push_enabled": boolean,"setlist_notifications_enabled": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id"?: string | null,"chat_muted"?: boolean,"critical_alerts_enabled"?: boolean,"default_reminder_offsets"?: (number)[],"equipment_notifications_enabled"?: boolean,"event_notifications_enabled"?: boolean,"id"?: string,"poll_notifications_enabled"?: boolean,"push_enabled"?: boolean,"setlist_notifications_enabled"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "band_id"?: string | null,"chat_muted"?: boolean,"critical_alerts_enabled"?: boolean,"default_reminder_offsets"?: (number)[],"equipment_notifications_enabled"?: boolean,"event_notifications_enabled"?: boolean,"id"?: string,"poll_notifications_enabled"?: boolean,"push_enabled"?: boolean,"setlist_notifications_enabled"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_preferences_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_preferences_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "band_id": string | null,"body": string,"category": string,"created_at": string,"dedup_key": string | null,"deep_link": string | null,"entity_id": string | null,"entity_type": string | null,"id": string,"priority": Database["public"]['Enums']["notification_priority"],"read_at": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id"?: string | null,"body": string,"category": string,"created_at"?: string,"dedup_key"?: string | null,"deep_link"?: string | null,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: string,"priority"?: Database["public"]['Enums']["notification_priority"],"read_at"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "band_id"?: string | null,"body"?: string,"category"?: string,"created_at"?: string,"dedup_key"?: string | null,"deep_link"?: string | null,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: string,"priority"?: Database["public"]['Enums']["notification_priority"],"read_at"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"personal_events": {
                  Row: {
                    "category": Database["public"]['Enums']["personal_event_category"],"created_at": string,"end_at": string,"id": string,"is_busy": boolean,"notes": string | null,"start_at": string,"time_zone": string,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: Database["public"]['Enums']["personal_event_category"],"created_at"?: string,"end_at": string,"id"?: string,"is_busy"?: boolean,"notes"?: string | null,"start_at": string,"time_zone"?: string,"title": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "category"?: Database["public"]['Enums']["personal_event_category"],"created_at"?: string,"end_at"?: string,"id"?: string,"is_busy"?: boolean,"notes"?: string | null,"start_at"?: string,"time_zone"?: string,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "personal_events_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"poll_options": {
                  Row: {
                    "band_id": string,"created_at": string,"end_at": string | null,"id": string,"label": string,"location_address": string | null,"location_map_url": string | null,"location_name": string | null,"poll_id": string,"song_suggestion_id": string | null,"sort_order": number,"start_at": string | null,"time_zone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"end_at"?: string | null,"id"?: string,"label": string,"location_address"?: string | null,"location_map_url"?: string | null,"location_name"?: string | null,"poll_id": string,"song_suggestion_id"?: string | null,"sort_order"?: number,"start_at"?: string | null,"time_zone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"end_at"?: string | null,"id"?: string,"label"?: string,"location_address"?: string | null,"location_map_url"?: string | null,"location_name"?: string | null,"poll_id"?: string,"song_suggestion_id"?: string | null,"sort_order"?: number,"start_at"?: string | null,"time_zone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fk_poll_options_song_suggestion"
      columns: ["band_id","song_suggestion_id"]
isOneToOne: false
      referencedRelation: "song_suggestions"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "poll_options_band_id_poll_id_fkey"
      columns: ["band_id","poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["band_id","id"]
    }
                  ]
                },"poll_participants": {
                  Row: {
                    "band_id": string,"created_at": string,"id": string,"is_active": boolean,"is_required": boolean,"poll_id": string,"user_id": string,"was_required": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_required"?: boolean,"poll_id": string,"user_id": string,"was_required"?: boolean
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_required"?: boolean,"poll_id"?: string,"user_id"?: string,"was_required"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_participants_band_id_poll_id_fkey"
      columns: ["band_id","poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "poll_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"poll_votes": {
                  Row: {
                    "availability": Database["public"]['Enums']["availability_vote"] | null,"band_id": string,"created_at": string,"id": string,"option_id": string,"participant_id": string,"poll_id": string,"updated_at": string,"user_id": string,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "availability"?: Database["public"]['Enums']["availability_vote"] | null,"band_id": string,"created_at"?: string,"id"?: string,"option_id": string,"participant_id": string,"poll_id": string,"updated_at"?: string,"user_id": string,"weight": number
                  }
                  Update: {
                    "availability"?: Database["public"]['Enums']["availability_vote"] | null,"band_id"?: string,"created_at"?: string,"id"?: string,"option_id"?: string,"participant_id"?: string,"poll_id"?: string,"updated_at"?: string,"user_id"?: string,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_votes_band_id_poll_id_option_id_fkey"
      columns: ["band_id","poll_id","option_id"]
isOneToOne: false
      referencedRelation: "poll_options"
      referencedColumns: ["band_id","poll_id","id"]
    },{
      foreignKeyName: "poll_votes_band_id_poll_id_participant_id_fkey"
      columns: ["band_id","poll_id","participant_id"]
isOneToOne: false
      referencedRelation: "poll_participants"
      referencedColumns: ["band_id","poll_id","id"]
    },{
      foreignKeyName: "poll_votes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"polls": {
                  Row: {
                    "allow_vote_changes": boolean,"band_id": string,"closed_at": string | null,"created_at": string,"created_by": string | null,"deadline_at": string | null,"description": string | null,"id": string,"linked_event_id": string | null,"min_attendance": number | null,"opened_at": string | null,"poll_type": Database["public"]['Enums']["poll_type"],"resolution_idempotency_key": string | null,"resolved_at": string | null,"resolved_by": string | null,"resolved_event_id": string | null,"resolved_option_id": string | null,"results_visibility": Database["public"]['Enums']["poll_results_visibility"],"status": Database["public"]['Enums']["poll_status"],"target_all_members": boolean,"title": string,"updated_at": string,"voting_mode": Database["public"]['Enums']["poll_voting_mode"]
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_vote_changes"?: boolean,"band_id": string,"closed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"deadline_at"?: string | null,"description"?: string | null,"id"?: string,"linked_event_id"?: string | null,"min_attendance"?: number | null,"opened_at"?: string | null,"poll_type": Database["public"]['Enums']["poll_type"],"resolution_idempotency_key"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"resolved_event_id"?: string | null,"resolved_option_id"?: string | null,"results_visibility"?: Database["public"]['Enums']["poll_results_visibility"],"status"?: Database["public"]['Enums']["poll_status"],"target_all_members"?: boolean,"title": string,"updated_at"?: string,"voting_mode": Database["public"]['Enums']["poll_voting_mode"]
                  }
                  Update: {
                    "allow_vote_changes"?: boolean,"band_id"?: string,"closed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"deadline_at"?: string | null,"description"?: string | null,"id"?: string,"linked_event_id"?: string | null,"min_attendance"?: number | null,"opened_at"?: string | null,"poll_type"?: Database["public"]['Enums']["poll_type"],"resolution_idempotency_key"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"resolved_event_id"?: string | null,"resolved_option_id"?: string | null,"results_visibility"?: Database["public"]['Enums']["poll_results_visibility"],"status"?: Database["public"]['Enums']["poll_status"],"target_all_members"?: boolean,"title"?: string,"updated_at"?: string,"voting_mode"?: Database["public"]['Enums']["poll_voting_mode"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "fk_polls_resolved_option"
      columns: ["band_id","id","resolved_option_id"]
isOneToOne: false
      referencedRelation: "poll_options"
      referencedColumns: ["band_id","poll_id","id"]
    },{
      foreignKeyName: "polls_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "polls_band_id_linked_event_id_fkey"
      columns: ["band_id","linked_event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "polls_band_id_resolved_event_id_fkey"
      columns: ["band_id","resolved_event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "polls_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "polls_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"first_name": string,"id": string,"instruments": (string)[],"is_deleted": boolean,"last_name": string,"nickname": string | null,"profile_completed": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"first_name": string,"id": string,"instruments"?: (string)[],"is_deleted"?: boolean,"last_name": string,"nickname"?: string | null,"profile_completed"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"first_name"?: string,"id"?: string,"instruments"?: (string)[],"is_deleted"?: boolean,"last_name"?: string,"nickname"?: string | null,"profile_completed"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rehearsal_studios": {
                  Row: {
                    "address": string | null,"backline_notes": string | null,"city": string,"country_region": string,"created_at": string,"created_by": string | null,"currency": string | null,"external_id": string | null,"hourly_rate": number | null,"id": string,"last_synced_at": string | null,"latitude": number | null,"longitude": number | null,"map_url": string | null,"name": string,"neighborhood": string | null,"opening_hours": string | null,"parking_notes": string | null,"phone": string | null,"room_count": number | null,"source": Database["public"]['Enums']["studio_source"],"status": Database["public"]['Enums']["studio_status"],"updated_at": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"backline_notes"?: string | null,"city": string,"country_region": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"external_id"?: string | null,"hourly_rate"?: number | null,"id"?: string,"last_synced_at"?: string | null,"latitude"?: number | null,"longitude"?: number | null,"map_url"?: string | null,"name": string,"neighborhood"?: string | null,"opening_hours"?: string | null,"parking_notes"?: string | null,"phone"?: string | null,"room_count"?: number | null,"source"?: Database["public"]['Enums']["studio_source"],"status"?: Database["public"]['Enums']["studio_status"],"updated_at"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"backline_notes"?: string | null,"city"?: string,"country_region"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"external_id"?: string | null,"hourly_rate"?: number | null,"id"?: string,"last_synced_at"?: string | null,"latitude"?: number | null,"longitude"?: number | null,"map_url"?: string | null,"name"?: string,"neighborhood"?: string | null,"opening_hours"?: string | null,"parking_notes"?: string | null,"phone"?: string | null,"room_count"?: number | null,"source"?: Database["public"]['Enums']["studio_source"],"status"?: Database["public"]['Enums']["studio_status"],"updated_at"?: string,"website_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "rehearsal_studios_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"setlist_items": {
                  Row: {
                    "band_id": string,"created_at": string,"duration_seconds": number | null,"id": string,"is_medley": boolean,"item_type": Database["public"]['Enums']["setlist_item_type"],"label": string | null,"medley_group_id": string | null,"medley_name": string | null,"notes": string | null,"position": number,"section": Database["public"]['Enums']["setlist_section"],"setlist_id": string,"song_id": string | null,"transition_note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"duration_seconds"?: number | null,"id"?: string,"is_medley"?: boolean,"item_type"?: Database["public"]['Enums']["setlist_item_type"],"label"?: string | null,"medley_group_id"?: string | null,"medley_name"?: string | null,"notes"?: string | null,"position": number,"section"?: Database["public"]['Enums']["setlist_section"],"setlist_id": string,"song_id"?: string | null,"transition_note"?: string | null
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"duration_seconds"?: number | null,"id"?: string,"is_medley"?: boolean,"item_type"?: Database["public"]['Enums']["setlist_item_type"],"label"?: string | null,"medley_group_id"?: string | null,"medley_name"?: string | null,"notes"?: string | null,"position"?: number,"section"?: Database["public"]['Enums']["setlist_section"],"setlist_id"?: string,"song_id"?: string | null,"transition_note"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "setlist_items_band_id_setlist_id_fkey"
      columns: ["band_id","setlist_id"]
isOneToOne: false
      referencedRelation: "setlists"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "setlist_items_band_id_song_id_fkey"
      columns: ["band_id","song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["band_id","id"]
    }
                  ]
                },"setlist_notification_debounce": {
                  Row: {
                    "band_id": string,"last_edited_by": string | null,"notify_after": string,"setlist_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"last_edited_by"?: string | null,"notify_after": string,"setlist_id": string
                  }
                  Update: {
                    "band_id"?: string,"last_edited_by"?: string | null,"notify_after"?: string,"setlist_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "setlist_notification_debounce_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "setlist_notification_debounce_last_edited_by_fkey"
      columns: ["last_edited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "setlist_notification_debounce_setlist_id_fkey"
      columns: ["setlist_id"]
isOneToOne: true
      referencedRelation: "setlists"
      referencedColumns: ["id"]
    }
                  ]
                },"setlists": {
                  Row: {
                    "band_id": string,"created_at": string,"created_by": string | null,"description": string | null,"id": string,"name": string,"setlist_type": Database["public"]['Enums']["setlist_type"],"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "band_id": string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"name": string,"setlist_type"?: Database["public"]['Enums']["setlist_type"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "band_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"name"?: string,"setlist_type"?: Database["public"]['Enums']["setlist_type"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "setlists_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "setlists_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "setlists_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"song_suggestions": {
                  Row: {
                    "artist": string | null,"band_id": string,"created_at": string,"created_song_id": string | null,"id": string,"notes": string | null,"poll_id": string | null,"reference_links": NonNullable<Json>,"reviewed_at": string | null,"reviewed_by": string | null,"status": Database["public"]['Enums']["song_suggestion_status"],"suggested_by": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "artist"?: string | null,"band_id": string,"created_at"?: string,"created_song_id"?: string | null,"id"?: string,"notes"?: string | null,"poll_id"?: string | null,"reference_links"?: NonNullable<Json>,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["song_suggestion_status"],"suggested_by": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "artist"?: string | null,"band_id"?: string,"created_at"?: string,"created_song_id"?: string | null,"id"?: string,"notes"?: string | null,"poll_id"?: string | null,"reference_links"?: NonNullable<Json>,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["song_suggestion_status"],"suggested_by"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "song_suggestions_band_id_created_song_id_fkey"
      columns: ["band_id","created_song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "song_suggestions_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "song_suggestions_band_id_poll_id_fkey"
      columns: ["band_id","poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["band_id","id"]
    },{
      foreignKeyName: "song_suggestions_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "song_suggestions_suggested_by_fkey"
      columns: ["suggested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"songs": {
                  Row: {
                    "artist": string | null,"band_id": string,"chord_sheet": string | null,"created_at": string,"created_by": string | null,"duration_seconds": number | null,"id": string,"lead_vocal": string | null,"lyrics_notes": string | null,"musical_key": string | null,"reference_links": NonNullable<Json>,"rehearsal_status": Database["public"]['Enums']["song_rehearsal_status"],"tempo_bpm": number | null,"time_signature": string | null,"title": string,"tuning": string | null,"updated_at": string,"version_arrangement": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "artist"?: string | null,"band_id": string,"chord_sheet"?: string | null,"created_at"?: string,"created_by"?: string | null,"duration_seconds"?: number | null,"id"?: string,"lead_vocal"?: string | null,"lyrics_notes"?: string | null,"musical_key"?: string | null,"reference_links"?: NonNullable<Json>,"rehearsal_status"?: Database["public"]['Enums']["song_rehearsal_status"],"tempo_bpm"?: number | null,"time_signature"?: string | null,"title": string,"tuning"?: string | null,"updated_at"?: string,"version_arrangement"?: string | null
                  }
                  Update: {
                    "artist"?: string | null,"band_id"?: string,"chord_sheet"?: string | null,"created_at"?: string,"created_by"?: string | null,"duration_seconds"?: number | null,"id"?: string,"lead_vocal"?: string | null,"lyrics_notes"?: string | null,"musical_key"?: string | null,"reference_links"?: NonNullable<Json>,"rehearsal_status"?: Database["public"]['Enums']["song_rehearsal_status"],"tempo_bpm"?: number | null,"time_signature"?: string | null,"title"?: string,"tuning"?: string | null,"updated_at"?: string,"version_arrangement"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "songs_band_id_fkey"
      columns: ["band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "songs_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_conflicts": {
                  Row: {
                    "conflict_kind": Database["public"]['Enums']["conflict_kind"],"created_at": string,"fingerprint": string,"gap_minutes": number | null,"id": string,"item_a_id": string,"item_a_type": Database["public"]['Enums']["schedule_item_type"],"item_b_id": string,"item_b_type": Database["public"]['Enums']["schedule_item_type"],"notified_severity": Database["public"]['Enums']["conflict_severity"] | null,"overlap_end_at": string | null,"overlap_start_at": string | null,"severity": Database["public"]['Enums']["conflict_severity"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conflict_kind": Database["public"]['Enums']["conflict_kind"],"created_at"?: string,"fingerprint": string,"gap_minutes"?: number | null,"id"?: string,"item_a_id": string,"item_a_type": Database["public"]['Enums']["schedule_item_type"],"item_b_id": string,"item_b_type": Database["public"]['Enums']["schedule_item_type"],"notified_severity"?: Database["public"]['Enums']["conflict_severity"] | null,"overlap_end_at"?: string | null,"overlap_start_at"?: string | null,"severity": Database["public"]['Enums']["conflict_severity"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "conflict_kind"?: Database["public"]['Enums']["conflict_kind"],"created_at"?: string,"fingerprint"?: string,"gap_minutes"?: number | null,"id"?: string,"item_a_id"?: string,"item_a_type"?: Database["public"]['Enums']["schedule_item_type"],"item_b_id"?: string,"item_b_type"?: Database["public"]['Enums']["schedule_item_type"],"notified_severity"?: Database["public"]['Enums']["conflict_severity"] | null,"overlap_end_at"?: string | null,"overlap_start_at"?: string | null,"severity"?: Database["public"]['Enums']["conflict_severity"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_conflicts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_preferences": {
                  Row: {
                    "active_band_id": string | null,"date_format": string,"default_currency": string,"locale": string,"theme": Database["public"]['Enums']["theme_pref"],"time_format": Database["public"]['Enums']["time_format_pref"],"time_zone": string,"travel_buffer_minutes": number,"updated_at": string,"user_id": string,"weight_unit": Database["public"]['Enums']["weight_unit_pref"]
                  }
                  ComputedFields: never
                  Insert: {
                    "active_band_id"?: string | null,"date_format"?: string,"default_currency"?: string,"locale"?: string,"theme"?: Database["public"]['Enums']["theme_pref"],"time_format"?: Database["public"]['Enums']["time_format_pref"],"time_zone"?: string,"travel_buffer_minutes"?: number,"updated_at"?: string,"user_id": string,"weight_unit"?: Database["public"]['Enums']["weight_unit_pref"]
                  }
                  Update: {
                    "active_band_id"?: string | null,"date_format"?: string,"default_currency"?: string,"locale"?: string,"theme"?: Database["public"]['Enums']["theme_pref"],"time_format"?: Database["public"]['Enums']["time_format_pref"],"time_zone"?: string,"travel_buffer_minutes"?: number,"updated_at"?: string,"user_id"?: string,"weight_unit"?: Database["public"]['Enums']["weight_unit_pref"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "fk_user_preferences_active_band"
      columns: ["active_band_id"]
isOneToOne: false
      referencedRelation: "bands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_preferences_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_privacy_settings": {
                  Row: {
                    "address_visibility": Database["public"]['Enums']["privacy_visibility"],"city_country_visibility": Database["public"]['Enums']["privacy_visibility"],"email_visibility": Database["public"]['Enums']["privacy_visibility"],"phone_visibility": Database["public"]['Enums']["privacy_visibility"],"share_cross_band_conflict_indicator": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address_visibility"?: Database["public"]['Enums']["privacy_visibility"],"city_country_visibility"?: Database["public"]['Enums']["privacy_visibility"],"email_visibility"?: Database["public"]['Enums']["privacy_visibility"],"phone_visibility"?: Database["public"]['Enums']["privacy_visibility"],"share_cross_band_conflict_indicator"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "address_visibility"?: Database["public"]['Enums']["privacy_visibility"],"city_country_visibility"?: Database["public"]['Enums']["privacy_visibility"],"email_visibility"?: Database["public"]['Enums']["privacy_visibility"],"phone_visibility"?: Database["public"]['Enums']["privacy_visibility"],"share_cross_band_conflict_indicator"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_privacy_settings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_private_contacts": {
                  Row: {
                    "address": string | null,"city": string | null,"country": string | null,"email": string,"phone": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"city"?: string | null,"country"?: string | null,"email": string,"phone"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "address"?: string | null,"city"?: string | null,"country"?: string | null,"email"?: string,"phone"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_private_contacts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_enqueue_notification":
{ Args: { "p_band_id": string,"p_body": string,"p_category": string,"p_dedup_key"?: string,"p_deep_link"?: string,"p_entity_id"?: string,"p_entity_type"?: string,"p_priority": Database["public"]['Enums']["notification_priority"],"p_title": string,"p_user_id": string }; Returns: string
                           },
"_recalculate_user_conflicts_internal":
{ Args: { "p_user_id": string }; Returns: number
                           },
"_schedule_default_event_reminders":
{ Args: { "p_event_id": string }; Returns: undefined
                           },
"accept_band_invitation":
{ Args: { "p_raw_token": string }; Returns: {
              "already_member": boolean,"band_id": string,"member_id": string
            }[]
                           },
"assign_event_equipment":
{ Args: { "p_equipment_id": string,"p_event_id": string,"p_notes"?: string,"p_quantity"?: number,"p_responsible_user_id"?: string }; Returns: {
              "assignment_id": string,"conflict_warning": string,"has_allocation_conflict": boolean
            }[]
                           },
"can_access_conversation":
{ Args: { "p_conversation_id": string }; Returns: boolean
                           },
"can_manage_equipment":
{ Args: { "p_equipment_id": string }; Returns: boolean
                           },
"can_view_equipment":
{ Args: { "p_equipment_id": string }; Returns: boolean
                           },
"can_view_poll_results":
{ Args: { "p_poll_id": string,"p_user_id": string }; Returns: boolean
                           },
"cancel_event":
{ Args: { "p_event_id": string }; Returns: {
              "band_id": string,
"cancelled_at": string | null,
"cancelled_by": string | null,
"confirmed_at": string | null,
"confirmed_by": string | null,
"created_at": string,
"created_by": string | null,
"description": string | null,
"end_at": string,
"event_type": Database["public"]['Enums']["event_type"],
"event_version": number,
"id": string,
"location_address": string | null,
"location_map_url": string | null,
"location_name": string | null,
"source_poll_id": string | null,
"start_at": string,
"status": Database["public"]['Enums']["event_status"],
"time_zone": string,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "events"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_pending_push_deliveries":
{ Args: { "p_limit"?: number }; Returns: {
              "body": string,"category": string,"deep_link": string,"delivery_id": string,"expo_push_tokens": (string)[],"notification_id": string,"priority": Database["public"]['Enums']["notification_priority"],"title": string,"user_id": string
            }[]
                           },
"close_expired_polls":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"close_poll":
{ Args: { "p_poll_id": string }; Returns: {
              "allow_vote_changes": boolean,
"band_id": string,
"closed_at": string | null,
"created_at": string,
"created_by": string | null,
"deadline_at": string | null,
"description": string | null,
"id": string,
"linked_event_id": string | null,
"min_attendance": number | null,
"opened_at": string | null,
"poll_type": Database["public"]['Enums']["poll_type"],
"resolution_idempotency_key": string | null,
"resolved_at": string | null,
"resolved_by": string | null,
"resolved_event_id": string | null,
"resolved_option_id": string | null,
"results_visibility": Database["public"]['Enums']["poll_results_visibility"],
"status": Database["public"]['Enums']["poll_status"],
"target_all_members": boolean,
"title": string,
"updated_at": string,
"voting_mode": Database["public"]['Enums']["poll_voting_mode"]
            }
                          SetofOptions: {
        from: "*"
        to: "polls"
        isOneToOne: true
        isSetofReturn: false
      } },
"complete_past_events":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"confirm_event":
{ Args: { "p_event_id": string }; Returns: {
              "band_id": string,
"cancelled_at": string | null,
"cancelled_by": string | null,
"confirmed_at": string | null,
"confirmed_by": string | null,
"created_at": string,
"created_by": string | null,
"description": string | null,
"end_at": string,
"event_type": Database["public"]['Enums']["event_type"],
"event_version": number,
"id": string,
"location_address": string | null,
"location_map_url": string | null,
"location_name": string | null,
"source_poll_id": string | null,
"start_at": string,
"status": Database["public"]['Enums']["event_status"],
"time_zone": string,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "events"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_band":
{ Args: { "p_color_hex": string,"p_default_rehearsal_location"?: string,"p_default_time_zone"?: string,"p_description"?: string,"p_genres"?: (string)[],"p_home_city"?: string,"p_home_country"?: string,"p_name": string }; Returns: {
              "color_hex": string,
"created_at": string,
"created_by": string | null,
"default_rehearsal_location": string | null,
"default_time_zone": string,
"deleted_at": string | null,
"description": string | null,
"genres": (string)[],
"home_city": string | null,
"home_country": string | null,
"id": string,
"logo_path": string | null,
"name": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "bands"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_band_invitation":
{ Args: { "p_band_id": string,"p_email"?: string,"p_expires_in_days"?: number,"p_max_uses"?: number,"p_type": Database["public"]['Enums']["invitation_type"] }; Returns: {
              "expires_at": string,"invitation_id": string,"raw_token": string
            }[]
                           },
"create_event":
{ Args: { "p_band_id": string,"p_description"?: string,"p_end_at": string,"p_event_type": Database["public"]['Enums']["event_type"],"p_location_address"?: string,"p_location_map_url"?: string,"p_location_name"?: string,"p_participant_user_ids"?: (string)[],"p_required_user_ids"?: (string)[],"p_start_at": string,"p_status"?: Database["public"]['Enums']["event_status"],"p_time_zone"?: string,"p_title": string }; Returns: {
              "band_id": string,
"cancelled_at": string | null,
"cancelled_by": string | null,
"confirmed_at": string | null,
"confirmed_by": string | null,
"created_at": string,
"created_by": string | null,
"description": string | null,
"end_at": string,
"event_type": Database["public"]['Enums']["event_type"],
"event_version": number,
"id": string,
"location_address": string | null,
"location_map_url": string | null,
"location_name": string | null,
"source_poll_id": string | null,
"start_at": string,
"status": Database["public"]['Enums']["event_status"],
"time_zone": string,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "events"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_band":
{ Args: { "p_band_id": string }; Returns: undefined
                           },
"duplicate_setlist":
{ Args: { "p_new_name": string,"p_source_setlist_id": string }; Returns: {
              "band_id": string,
"created_at": string,
"created_by": string | null,
"description": string | null,
"id": string,
"name": string,
"setlist_type": Database["public"]['Enums']["setlist_type"],
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "setlists"
        isOneToOne: true
        isSetofReturn: false
      } },
"flush_debounced_setlist_alerts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"get_band_conversations_with_unread":
{ Args: { "p_band_id": string }; Returns: {
              "band_id": string,"conversation_id": string,"conversation_type": Database["public"]['Enums']["conversation_type"],"event_id": string,"last_message_at": string,"last_message_body": string,"title": string,"unread_count": number
            }[]
                           },
"get_band_equipment_inventory":
{ Args: { "p_band_id": string }; Returns: {
              "brand": string,"category": Database["public"]['Enums']["equipment_category"],"color": string,"condition": Database["public"]['Enums']["equipment_condition"],"currency": string,"equipment_id": string,"estimated_value": number,"has_serial_number": boolean,"invoice_attachment_id": string,"model": string,"name": string,"notes": string,"owner_display_name": string,"owner_user_id": string,"ownership_type": Database["public"]['Enums']["equipment_ownership_type"],"photo_path": string,"purchase_price": number,"quantity": number,"serial_number": string,"storage_location": string,"weight_kg": number
            }[]
                           },
"get_band_equipment_valuation_summary":
{ Args: { "p_band_id": string }; Returns: {
              "currency": string,"missing_value_count": number,"missing_weight_count": number,"total_estimated_value": number,"total_purchase_price": number,"total_weight_kg": number,"valued_item_count": number
            }[]
                           },
"get_band_member_directory":
{ Args: { "p_band_id": string }; Returns: {
              "address": string,"avatar_path": string,"band_instruments": (string)[],"city": string,"country": string,"email": string,"first_name": string,"joined_at": string,"last_name": string,"member_id": string,"musical_roles": (string)[],"nickname": string,"phone": string,"profile_instruments": (string)[],"role": Database["public"]['Enums']["band_role"],"status": Database["public"]['Enums']["membership_status"],"user_id": string
            }[]
                           },
"get_poll_recommendations":
{ Args: { "p_poll_id": string }; Returns: {
              "available_count": number,"end_at": string,"has_eligible_option": boolean,"is_eligible": boolean,"is_preliminary": boolean,"is_tied": boolean,"known_permitted_conflict_count": number,"label": string,"location_name": string,"maybe_count": number,"option_id": string,"pending_count": number,"rank_order": number,"responded_participants": number,"results_hidden": boolean,"score": number,"sort_order": number,"start_at": string,"time_zone": string,"total_participants": number,"unavailable_count": number,"unmet_requirements": (string)[]
            }[]
                           },
"get_unified_calendar":
{ Args: { "p_band_id"?: string,"p_end_at": string,"p_include_proposed"?: boolean,"p_start_at": string }; Returns: {
              "band_color_hex": string,"band_id": string,"band_name": string,"end_at": string,"event_type": string,"has_conflict": boolean,"highest_conflict_severity": Database["public"]['Enums']["conflict_severity"],"is_busy": boolean,"item_id": string,"item_type": Database["public"]['Enums']["schedule_item_type"],"location_name": string,"poll_id": string,"rsvp_note": string,"rsvp_status": string,"start_at": string,"status": string,"subtitle": string,"time_zone": string,"title": string
            }[]
                           },
"has_active_equipment_band_access":
{ Args: { "p_equipment_id": string }; Returns: boolean
                           },
"is_band_admin":
{ Args: { "p_band_id": string }; Returns: boolean
                           },
"is_band_member":
{ Args: { "p_band_id": string }; Returns: boolean
                           },
"is_band_owner":
{ Args: { "p_band_id": string }; Returns: boolean
                           },
"is_event_visible":
{ Args: { "p_event_id": string }; Returns: boolean
                           },
"is_poll_visible":
{ Args: { "p_poll_id": string }; Returns: boolean
                           },
"leave_band":
{ Args: { "p_band_id": string }; Returns: undefined
                           },
"mark_conversation_read":
{ Args: { "p_conversation_id": string,"p_last_read_message_id"?: string }; Returns: undefined
                           },
"mark_notifications_read":
{ Args: { "p_notification_ids"?: (string)[] }; Returns: number
                           },
"process_due_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"publish_poll":
{ Args: { "p_participant_ids"?: (string)[],"p_poll_id": string,"p_required_user_ids"?: (string)[] }; Returns: {
              "allow_vote_changes": boolean,
"band_id": string,
"closed_at": string | null,
"created_at": string,
"created_by": string | null,
"deadline_at": string | null,
"description": string | null,
"id": string,
"linked_event_id": string | null,
"min_attendance": number | null,
"opened_at": string | null,
"poll_type": Database["public"]['Enums']["poll_type"],
"resolution_idempotency_key": string | null,
"resolved_at": string | null,
"resolved_by": string | null,
"resolved_event_id": string | null,
"resolved_option_id": string | null,
"results_visibility": Database["public"]['Enums']["poll_results_visibility"],
"status": Database["public"]['Enums']["poll_status"],
"target_all_members": boolean,
"title": string,
"updated_at": string,
"voting_mode": Database["public"]['Enums']["poll_voting_mode"]
            }
                          SetofOptions: {
        from: "*"
        to: "polls"
        isOneToOne: true
        isSetofReturn: false
      } },
"recalculate_user_conflicts":
{ Args: { "p_user_id"?: string }; Returns: number
                           },
"remove_band_member":
{ Args: { "p_band_id": string,"p_target_user_id": string }; Returns: undefined
                           },
"reorder_setlist_items":
{ Args: { "p_ordered_item_ids": (string)[],"p_setlist_id": string }; Returns: undefined
                           },
"resolve_poll":
{ Args: { "p_idempotency_key"?: string,"p_option_id": string,"p_override_ineligible"?: boolean,"p_poll_id": string }; Returns: {
              "already_resolved": boolean,"poll_id": string,"resolved_event_id": string,"resolved_option_id": string
            }[]
                           },
"review_event_proposal":
{ Args: { "p_decision": string,"p_proposal_id": string }; Returns: {
              "band_id": string,
"created_at": string,
"event_type": Database["public"]['Enums']["event_type"],
"id": string,
"location_name": string | null,
"notes": string | null,
"proposed_by": string,
"proposed_end_at": string,
"proposed_start_at": string,
"resulting_event_id": string | null,
"resulting_poll_id": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": Database["public"]['Enums']["proposal_status"],
"time_zone": string,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "event_proposals"
        isOneToOne: true
        isSetofReturn: false
      } },
"revoke_band_invitation":
{ Args: { "p_invitation_id": string }; Returns: undefined
                           },
"search_rehearsal_studios":
{ Args: { "p_city"?: string,"p_country_region"?: string,"p_neighborhood"?: string,"p_query"?: string }; Returns: {
              "address": string | null,
"backline_notes": string | null,
"city": string,
"country_region": string,
"created_at": string,
"created_by": string | null,
"currency": string | null,
"external_id": string | null,
"hourly_rate": number | null,
"id": string,
"last_synced_at": string | null,
"latitude": number | null,
"longitude": number | null,
"map_url": string | null,
"name": string,
"neighborhood": string | null,
"opening_hours": string | null,
"parking_notes": string | null,
"phone": string | null,
"room_count": number | null,
"source": Database["public"]['Enums']["studio_source"],
"status": Database["public"]['Enums']["studio_status"],
"updated_at": string,
"website_url": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "rehearsal_studios"
        isOneToOne: false
        isSetofReturn: true
      } },
"send_poll_deadline_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"set_event_rsvp":
{ Args: { "p_event_id": string,"p_rsvp_note"?: string,"p_rsvp_status": Database["public"]['Enums']["rsvp_status"] }; Returns: {
              "band_id": string,
"created_at": string,
"event_id": string,
"id": string,
"invited_by": string | null,
"is_required": boolean,
"rsvp_note": string | null,
"rsvp_reset_at": string | null,
"rsvp_status": Database["public"]['Enums']["rsvp_status"],
"rsvp_updated_at": string | null,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "event_participants"
        isOneToOne: true
        isSetofReturn: false
      } },
"shares_active_band_with":
{ Args: { "p_other_user_id": string }; Returns: boolean
                           },
"soft_delete_message":
{ Args: { "p_message_id": string }; Returns: {
              "band_id": string,
"body": string | null,
"conversation_id": string,
"created_at": string,
"deleted_at": string | null,
"deleted_by": string | null,
"edited_at": string | null,
"id": string,
"is_pinned": boolean,
"pinned_at": string | null,
"pinned_by": string | null,
"reply_to_message_id": string | null,
"sender_id": string | null,
"system_entity_id": string | null,
"system_entity_type": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "messages"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_poll_vote":
{ Args: { "p_availability"?: Database["public"]['Enums']["availability_vote"],"p_option_id": string,"p_poll_id": string }; Returns: {
              "availability": Database["public"]['Enums']["availability_vote"] | null,
"band_id": string,
"created_at": string,
"id": string,
"option_id": string,
"participant_id": string,
"poll_id": string,
"updated_at": string,
"user_id": string,
"weight": number
            }
                          SetofOptions: {
        from: "*"
        to: "poll_votes"
        isOneToOne: true
        isSetofReturn: false
      } },
"toggle_message_pin":
{ Args: { "p_message_id": string,"p_pinned": boolean }; Returns: {
              "band_id": string,
"body": string | null,
"conversation_id": string,
"created_at": string,
"deleted_at": string | null,
"deleted_by": string | null,
"edited_at": string | null,
"id": string,
"is_pinned": boolean,
"pinned_at": string | null,
"pinned_by": string | null,
"reply_to_message_id": string | null,
"sender_id": string | null,
"system_entity_id": string | null,
"system_entity_type": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "messages"
        isOneToOne: true
        isSetofReturn: false
      } },
"transfer_band_ownership":
{ Args: { "p_band_id": string,"p_former_owner_role"?: Database["public"]['Enums']["band_role"],"p_new_owner_user_id": string }; Returns: undefined
                           },
"update_member_role":
{ Args: { "p_band_id": string,"p_new_role": Database["public"]['Enums']["band_role"],"p_target_user_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "attachment_entity_type": "event"|"song"|"message"|"equipment_shared"|"equipment_private","availability_vote": "preferred"|"available"|"maybe"|"unavailable","band_role": "owner"|"admin"|"member","conflict_kind": "overlap"|"travel_buffer","conflict_severity": "high"|"medium"|"low","conversation_type": "general"|"announcements"|"event_discussion"|"system","delivery_channel": "push"|"email","delivery_status": "pending"|"sending"|"sent"|"failed"|"skipped","device_platform": "ios"|"android","equipment_category": "instruments"|"amplifiers"|"audio_equipment"|"effects"|"accessories"|"lighting"|"other","equipment_condition": "new"|"excellent"|"good"|"fair"|"needs_repair","equipment_ownership_type": "personal"|"band","event_status": "draft"|"tentative"|"confirmed"|"completed"|"cancelled","event_type": "rehearsal"|"concert_gig"|"soundcheck"|"meeting"|"recording_session"|"travel"|"other","invitation_status": "pending"|"accepted"|"declined"|"expired"|"revoked","invitation_type": "email"|"link","membership_status": "active"|"inactive"|"left"|"removed","notification_priority": "high"|"normal","personal_event_category": "work"|"travel"|"holiday"|"personal"|"other","poll_results_visibility": "live"|"after_vote"|"after_close","poll_status": "draft"|"open"|"closed"|"resolved"|"cancelled","poll_type": "date_time"|"location"|"event_option"|"general"|"song_selection","poll_voting_mode": "availability"|"single_choice"|"multi_choice","privacy_visibility": "private"|"band_admins"|"band_members","proposal_status": "pending"|"approved"|"converted_to_poll"|"declined","reminder_status": "scheduled"|"processing"|"sent"|"cancelled","rsvp_status": "going"|"maybe"|"not_going"|"no_response","schedule_item_type": "event"|"personal_event"|"poll_option","setlist_item_type": "song"|"break","setlist_section": "main"|"encore","setlist_type": "rehearsal"|"concert"|"other","song_rehearsal_status": "new"|"in_practice"|"ready"|"archived","song_suggestion_status": "pending"|"accepted"|"in_poll"|"declined","studio_source": "osm"|"overture"|"community","studio_status": "active"|"pending_review"|"archived","theme_pref": "system"|"light"|"dark","time_format_pref": "12h"|"24h","weight_unit_pref": "kg"|"lb"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "attachment_entity_type": ["event", "song", "message", "equipment_shared", "equipment_private"],"availability_vote": ["preferred", "available", "maybe", "unavailable"],"band_role": ["owner", "admin", "member"],"conflict_kind": ["overlap", "travel_buffer"],"conflict_severity": ["high", "medium", "low"],"conversation_type": ["general", "announcements", "event_discussion", "system"],"delivery_channel": ["push", "email"],"delivery_status": ["pending", "sending", "sent", "failed", "skipped"],"device_platform": ["ios", "android"],"equipment_category": ["instruments", "amplifiers", "audio_equipment", "effects", "accessories", "lighting", "other"],"equipment_condition": ["new", "excellent", "good", "fair", "needs_repair"],"equipment_ownership_type": ["personal", "band"],"event_status": ["draft", "tentative", "confirmed", "completed", "cancelled"],"event_type": ["rehearsal", "concert_gig", "soundcheck", "meeting", "recording_session", "travel", "other"],"invitation_status": ["pending", "accepted", "declined", "expired", "revoked"],"invitation_type": ["email", "link"],"membership_status": ["active", "inactive", "left", "removed"],"notification_priority": ["high", "normal"],"personal_event_category": ["work", "travel", "holiday", "personal", "other"],"poll_results_visibility": ["live", "after_vote", "after_close"],"poll_status": ["draft", "open", "closed", "resolved", "cancelled"],"poll_type": ["date_time", "location", "event_option", "general", "song_selection"],"poll_voting_mode": ["availability", "single_choice", "multi_choice"],"privacy_visibility": ["private", "band_admins", "band_members"],"proposal_status": ["pending", "approved", "converted_to_poll", "declined"],"reminder_status": ["scheduled", "processing", "sent", "cancelled"],"rsvp_status": ["going", "maybe", "not_going", "no_response"],"schedule_item_type": ["event", "personal_event", "poll_option"],"setlist_item_type": ["song", "break"],"setlist_section": ["main", "encore"],"setlist_type": ["rehearsal", "concert", "other"],"song_rehearsal_status": ["new", "in_practice", "ready", "archived"],"song_suggestion_status": ["pending", "accepted", "in_poll", "declined"],"studio_source": ["osm", "overture", "community"],"studio_status": ["active", "pending_review", "archived"],"theme_pref": ["system", "light", "dark"],"time_format_pref": ["12h", "24h"],"weight_unit_pref": ["kg", "lb"]
          }
        }
} as const
