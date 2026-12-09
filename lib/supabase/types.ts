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
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      activity_log: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          meta: NonNullable<Json>
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: never
          meta?: NonNullable<Json>
          trip_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          meta?: NonNullable<Json>
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      budgets: {
        Row: {
          amount_minor: number
          category: Database["public"]["Enums"]["expense_category"]
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          category: Database["public"]["Enums"]["expense_category"]
          trip_id: string
        }
        Update: {
          amount_minor?: number
          category?: Database["public"]["Enums"]["expense_category"]
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_splits: {
        Row: {
          amount_minor: number
          expense_id: string
          member_id: string
          override: boolean
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          expense_id: string
          member_id: string
          override?: boolean
          trip_id: string
        }
        Update: {
          amount_minor?: number
          expense_id?: string
          member_id?: string
          override?: boolean
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_splits_expense_id_trip_id_fkey"
            columns: ["expense_id", "trip_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id", "trip_id"]
          },
          {
            foreignKeyName: "expense_splits_member_id_trip_id_fkey"
            columns: ["member_id", "trip_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id", "trip_id"]
          },
          {
            foreignKeyName: "expense_splits_member_id_trip_id_fkey"
            columns: ["member_id", "trip_id"]
            isOneToOne: false
            referencedRelation: "trip_balances"
            referencedColumns: ["member_id", "trip_id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount_minor: number
          category: Database["public"]["Enums"]["expense_category"]
          created_at: string
          created_by: string | null
          deleted_at: string | null
          expense_date: string
          id: string
          is_fixed: boolean
          notes: string | null
          paid_by: string
          split_type: Database["public"]["Enums"]["split_kind"]
          title: string
          trip_id: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          category?: Database["public"]["Enums"]["expense_category"]
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          expense_date: string
          id?: string
          is_fixed?: boolean
          notes?: string | null
          paid_by: string
          split_type?: Database["public"]["Enums"]["split_kind"]
          title: string
          trip_id: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          amount_minor?: number
          category?: Database["public"]["Enums"]["expense_category"]
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          expense_date?: string
          id?: string
          is_fixed?: boolean
          notes?: string | null
          paid_by?: string
          split_type?: Database["public"]["Enums"]["split_kind"]
          title?: string
          trip_id?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "expenses_paid_by_trip_id_fkey"
            columns: ["paid_by", "trip_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id", "trip_id"]
          },
          {
            foreignKeyName: "expenses_paid_by_trip_id_fkey"
            columns: ["paid_by", "trip_id"]
            isOneToOne: false
            referencedRelation: "trip_balances"
            referencedColumns: ["member_id", "trip_id"]
          },
          {
            foreignKeyName: "expenses_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          created_at: string
          display_name: string
          id: string
          joined_at: string
          left_at: string | null
          role: Database["public"]["Enums"]["member_role"]
          trip_id: string
          upi_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          joined_at?: string
          left_at?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          trip_id: string
          upi_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          joined_at?: string
          left_at?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          trip_id?: string
          upi_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "members_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_minor: number
          created_at: string
          created_by: string | null
          deleted_at: string | null
          from_member: string
          id: string
          note: string | null
          paid_on: string
          to_member: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          from_member: string
          id?: string
          note?: string | null
          paid_on?: string
          to_member: string
          trip_id: string
        }
        Update: {
          amount_minor?: number
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          from_member?: string
          id?: string
          note?: string | null
          paid_on?: string
          to_member?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_from_member_trip_id_fkey"
            columns: ["from_member", "trip_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id", "trip_id"]
          },
          {
            foreignKeyName: "payments_from_member_trip_id_fkey"
            columns: ["from_member", "trip_id"]
            isOneToOne: false
            referencedRelation: "trip_balances"
            referencedColumns: ["member_id", "trip_id"]
          },
          {
            foreignKeyName: "payments_to_member_trip_id_fkey"
            columns: ["to_member", "trip_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id", "trip_id"]
          },
          {
            foreignKeyName: "payments_to_member_trip_id_fkey"
            columns: ["to_member", "trip_id"]
            isOneToOne: false
            referencedRelation: "trip_balances"
            referencedColumns: ["member_id", "trip_id"]
          },
          {
            foreignKeyName: "payments_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      stops: {
        Row: {
          ai_guide: Json | null
          ai_guide_at: string | null
          ai_guide_for: string | null
          arrive_at: string | null
          created_at: string
          deleted_at: string | null
          depart_at: string | null
          id: string
          lat: number | null
          lng: number | null
          mode_to_next: Database["public"]["Enums"]["travel_mode"] | null
          name: string
          notes: string | null
          position: string
          stay_minutes: number | null
          trip_id: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          ai_guide?: Json | null
          ai_guide_at?: string | null
          ai_guide_for?: string | null
          arrive_at?: string | null
          created_at?: string
          deleted_at?: string | null
          depart_at?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          mode_to_next?: Database["public"]["Enums"]["travel_mode"] | null
          name: string
          notes?: string | null
          position: string
          stay_minutes?: number | null
          trip_id: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          ai_guide?: Json | null
          ai_guide_at?: string | null
          ai_guide_for?: string | null
          arrive_at?: string | null
          created_at?: string
          deleted_at?: string | null
          depart_at?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          mode_to_next?: Database["public"]["Enums"]["travel_mode"] | null
          name?: string
          notes?: string | null
          position?: string
          stay_minutes?: number | null
          trip_id?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "stops_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          closed_at: string | null
          created_at: string
          created_by: string
          currency: string
          destination: string
          end_date: string
          id: string
          is_demo: boolean
          join_code: string
          name: string
          origin: string
          start_date: string
          status: Database["public"]["Enums"]["trip_status"]
          timezone: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          destination: string
          end_date: string
          id?: string
          is_demo?: boolean
          join_code: string
          name: string
          origin: string
          start_date: string
          status?: Database["public"]["Enums"]["trip_status"]
          timezone?: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          destination?: string
          end_date?: string
          id?: string
          is_demo?: boolean
          join_code?: string
          name?: string
          origin?: string
          start_date?: string
          status?: Database["public"]["Enums"]["trip_status"]
          timezone?: string
        }
        Relationships: []
      }
    }
    Views: {
      trip_balances: {
        Row: {
          consumed: number | null
          display_name: string | null
          member_id: string | null
          paid: number | null
          trip_id: string | null
        }
        ComputedFields: never
        Insert: {
          consumed?: never
          display_name?: string | null
          member_id?: string | null
          paid?: never
          trip_id?: string | null
        }
        Update: {
          consumed?: never
          display_name?: string | null
          member_id?: string | null
          paid?: never
          trip_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "members_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _gen_join_code: { Args: Record<PropertyKey, never>; Returns: string }
      _log: {
        Args: {
          p_action: string
          p_entity: string
          p_entity_id: string
          p_meta?: Json
          p_trip: string
        }
        Returns: undefined
      }
      _seed_expense: {
        Args: {
          p_amt: number
          p_cat: Database["public"]["Enums"]["expense_category"]
          p_date: string
          p_fixed?: boolean
          p_ids: string[]
          p_payer: string
          p_title: string
          t: string
        }
        Returns: undefined
      }
      _write_splits: {
        Args: {
          p_amount: number
          p_date: string
          p_expense: string
          p_splits: Json
          p_trip: string
          p_type: Database["public"]["Enums"]["split_kind"]
        }
        Returns: undefined
      }
      add_guest: {
        Args: { p_joined_at?: string; p_name: string; p_trip: string }
        Returns: string
      }
      close_trip: { Args: { p_trip: string }; Returns: undefined }
      create_expense: {
        Args: {
          p_amount_minor: number
          p_category: Database["public"]["Enums"]["expense_category"]
          p_date: string
          p_id: string
          p_is_fixed: boolean
          p_notes: string
          p_paid_by: string
          p_split_type: Database["public"]["Enums"]["split_kind"]
          p_splits: Json
          p_title: string
          p_trip: string
        }
        Returns: string
      }
      create_trip: {
        Args: {
          p_currency?: string
          p_destination: string
          p_display_name?: string
          p_end: string
          p_name: string
          p_origin: string
          p_start: string
          p_timezone?: string
        }
        Returns: string
      }
      delete_expense: {
        Args: { p_expected_version?: number; p_id: string }
        Returns: undefined
      }
      delete_payment: { Args: { p_id: string }; Returns: undefined }
      health_check: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_active_member: { Args: { t: string }; Returns: boolean }
      is_trip_admin: { Args: { t: string }; Returns: boolean }
      is_trip_member: { Args: { t: string }; Returns: boolean }
      join_trip: {
        Args: { p_claim?: string; p_code: string; p_display_name: string }
        Returns: string
      }
      member_eligible_on: {
        Args: { p_date: string; p_member: string }
        Returns: boolean
      }
      my_member_id: { Args: { t: string }; Returns: string }
      preview_trip: { Args: { p_code: string }; Returns: Json }
      rebalance_stops: {
        Args: { p_items: Json; p_trip: string }
        Returns: undefined
      }
      record_payment: {
        Args: {
          p_amount: number
          p_from: string
          p_id: string
          p_note?: string
          p_to: string
          p_trip: string
        }
        Returns: string
      }
      reopen_trip: { Args: { p_trip: string }; Returns: undefined }
      reset_demo_trip: { Args: Record<PropertyKey, never>; Returns: string }
      restore_expense: { Args: { p_id: string }; Returns: undefined }
      rotate_join_code: { Args: { p_trip: string }; Returns: string }
      seed_demo_trip: { Args: { p_display_name?: string }; Returns: string }
      set_budget: {
        Args: {
          p_amount: number
          p_category: Database["public"]["Enums"]["expense_category"]
          p_trip: string
        }
        Returns: undefined
      }
      set_member_joined: {
        Args: { p_joined_at: string; p_member: string }
        Returns: undefined
      }
      set_member_left: {
        Args: { p_left_at: string; p_member: string }
        Returns: undefined
      }
      set_member_role: {
        Args: {
          p_member: string
          p_role: Database["public"]["Enums"]["member_role"]
        }
        Returns: undefined
      }
      set_upi_id: {
        Args: { p_member: string; p_upi: string }
        Returns: undefined
      }
      trip_is_open: { Args: { t: string }; Returns: boolean }
      unlink_member: { Args: { p_member: string }; Returns: undefined }
      update_expense: {
        Args: {
          p_amount_minor: number
          p_category: Database["public"]["Enums"]["expense_category"]
          p_date: string
          p_expected_version: number
          p_id: string
          p_is_fixed: boolean
          p_notes: string
          p_paid_by: string
          p_split_type: Database["public"]["Enums"]["split_kind"]
          p_splits: Json
          p_title: string
        }
        Returns: number
      }
      update_trip: {
        Args: {
          p_currency: string
          p_destination: string
          p_end: string
          p_name: string
          p_origin: string
          p_start: string
          p_timezone: string
          p_trip: string
        }
        Returns: undefined
      }
    }
    Enums: {
      expense_category:
        | "stay"
        | "food"
        | "transport"
        | "activities"
        | "shopping"
        | "other"
      member_role: "admin" | "member"
      split_kind: "equal" | "exact"
      travel_mode: "car" | "bus" | "train" | "flight" | "bike" | "walk"
      trip_status: "open" | "closed"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      expense_category: [
        "stay",
        "food",
        "transport",
        "activities",
        "shopping",
        "other",
      ],
      member_role: ["admin", "member"],
      split_kind: ["equal", "exact"],
      travel_mode: ["car", "bus", "train", "flight", "bike", "walk"],
      trip_status: ["open", "closed"],
    },
  },
} as const
