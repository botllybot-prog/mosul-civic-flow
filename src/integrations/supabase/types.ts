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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      book_alert_rules: {
        Row: {
          created_at: string
          enabled: boolean
          threshold_minutes: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          threshold_minutes: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          threshold_minutes?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      book_alerts: {
        Row: {
          book_id: string
          book_name: string
          book_number: string
          created_at: string
          department: string
          entered_at: string
          exceeded_at: string
          id: string
          movement_id: string
          read_at: string | null
          threshold_minutes: number
          user_id: string
        }
        Insert: {
          book_id: string
          book_name: string
          book_number: string
          created_at?: string
          department: string
          entered_at: string
          exceeded_at: string
          id?: string
          movement_id: string
          read_at?: string | null
          threshold_minutes: number
          user_id: string
        }
        Update: {
          book_id?: string
          book_name?: string
          book_number?: string
          created_at?: string
          department?: string
          entered_at?: string
          exceeded_at?: string
          id?: string
          movement_id?: string
          read_at?: string | null
          threshold_minutes?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_alerts_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "book_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      book_attachments: {
        Row: {
          book_id: string
          created_at: string
          file_name: string
          id: string
          path: string
          size_bytes: number
          user_id: string
        }
        Insert: {
          book_id: string
          created_at?: string
          file_name: string
          id?: string
          path: string
          size_bytes?: number
          user_id: string
        }
        Update: {
          book_id?: string
          created_at?: string
          file_name?: string
          id?: string
          path?: string
          size_bytes?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_attachments_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "erp_records"
            referencedColumns: ["id"]
          },
        ]
      }
      book_movements: {
        Row: {
          actor_id: string | null
          book_id: string
          department: string
          entered_at: string
          id: string
          left_at: string | null
          seen_at: string | null
          station: string | null
          unit_id: string | null
        }
        Insert: {
          actor_id?: string | null
          book_id: string
          department: string
          entered_at?: string
          id?: string
          left_at?: string | null
          seen_at?: string | null
          station?: string | null
          unit_id?: string | null
        }
        Update: {
          actor_id?: string | null
          book_id?: string
          department?: string
          entered_at?: string
          id?: string
          left_at?: string | null
          seen_at?: string | null
          station?: string | null
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "book_movements_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "erp_records"
            referencedColumns: ["id"]
          },
        ]
      }
      book_signatures: {
        Row: {
          book_id: string
          created_at: string
          id: string
          image: string
          kind: string
          signer_name: string
          user_id: string
        }
        Insert: {
          book_id: string
          created_at?: string
          id?: string
          image: string
          kind?: string
          signer_name: string
          user_id: string
        }
        Update: {
          book_id?: string
          created_at?: string
          id?: string
          image?: string
          kind?: string
          signer_name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_signatures_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "erp_records"
            referencedColumns: ["id"]
          },
        ]
      }
      erp_records: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          payload: Json
          sector_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          name: string
          payload?: Json
          sector_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          payload?: Json
          sector_id?: string | null
        }
        Relationships: []
      }
      external_agencies: {
        Row: {
          category: string
          created_at: string
          id: string
          name: string
          official_name: string
        }
        Insert: {
          category?: string
          created_at?: string
          id?: string
          name: string
          official_name?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          name?: string
          official_name?: string
        }
        Relationships: []
      }
      external_dispatches: {
        Row: {
          book_id: string
          book_snapshot: Json
          created_at: string
          id: string
          out_date: string
          out_number: string
          recipients: Json
          signatures_snapshot: Json
          user_id: string
        }
        Insert: {
          book_id: string
          book_snapshot: Json
          created_at?: string
          id?: string
          out_date: string
          out_number: string
          recipients: Json
          signatures_snapshot: Json
          user_id: string
        }
        Update: {
          book_id?: string
          book_snapshot?: Json
          created_at?: string
          id?: string
          out_date?: string
          out_number?: string
          recipients?: Json
          signatures_snapshot?: Json
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_dispatches_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "erp_records"
            referencedColumns: ["id"]
          },
        ]
      }
      gps_locations: {
        Row: {
          accuracy: number | null
          latitude: number
          longitude: number
          updated_at: string
          user_id: string
          vehicle_id: string | null
        }
        Insert: {
          accuracy?: number | null
          latitude: number
          longitude: number
          updated_at?: string
          user_id: string
          vehicle_id?: string | null
        }
        Update: {
          accuracy?: number | null
          latitude?: number
          longitude?: number
          updated_at?: string
          user_id?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gps_locations_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "erp_records"
            referencedColumns: ["id"]
          },
        ]
      }
      store_fields: {
        Row: {
          created_at: string
          id: string
          label: string
        }
        Insert: {
          created_at?: string
          id?: string
          label: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
        }
        Relationships: []
      }
      store_items: {
        Row: {
          created_at: string
          extra: Json
          id: string
          location: string
          name: string
          quantity: number
          serial: string
          unit_id: string
        }
        Insert: {
          created_at?: string
          extra?: Json
          id?: string
          location?: string
          name: string
          quantity?: number
          serial: string
          unit_id: string
        }
        Update: {
          created_at?: string
          extra?: Json
          id?: string
          location?: string
          name?: string
          quantity?: number
          serial?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_items_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "erp_records"
            referencedColumns: ["id"]
          },
        ]
      }
      store_movements: {
        Row: {
          created_at: string
          direction: string
          id: string
          item_id: string
          note: string
          party: string
          quantity: number
          user_id: string
        }
        Insert: {
          created_at?: string
          direction: string
          id?: string
          item_id: string
          note?: string
          party?: string
          quantity: number
          user_id: string
        }
        Update: {
          created_at?: string
          direction?: string
          id?: string
          item_id?: string
          note?: string
          party?: string
          quantity?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "store_items"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_accounts: {
        Row: {
          created_at: string
          email: string
          kind: string
          unit_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          email: string
          kind: string
          unit_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          kind?: string
          unit_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_accounts_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "erp_records"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          sector_id: string | null
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          sector_id?: string | null
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          sector_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _acting_unit: { Args: { _book: string }; Returns: string }
      _memo_holds: { Args: { _book: string; _box: string }; Returns: boolean }
      _memo_leave: { Args: { _book: string; _box: string }; Returns: undefined }
      _memo_number: { Args: { _box: string; _skip: string }; Returns: string }
      _move_book: {
        Args: {
          _book: string
          _department: string
          _station: string
          _status: string
          _unit: string
        }
        Returns: undefined
      }
      _refresh_holders: { Args: { _book: string }; Returns: number }
      _sees_book_direct: { Args: { _id: string }; Returns: boolean }
      attachment_book: { Args: { _name: string }; Returns: string }
      book_root: { Args: { _id: string }; Returns: string }
      can_see_book: { Args: { _id: string }; Returns: boolean }
      circular_confirm: { Args: { _book: string }; Returns: undefined }
      circular_forward: {
        Args: { _book: string; _units: string[] }
        Returns: undefined
      }
      director_approve: { Args: { _book: string }; Returns: undefined }
      director_hold: { Args: { _book: string }; Returns: undefined }
      director_refer: {
        Args: { _book: string; _unit: string }
        Returns: undefined
      }
      director_refer_many: {
        Args: { _book: string; _early?: boolean; _units: string[] }
        Returns: undefined
      }
      external_dispatch_save: {
        Args: {
          _agencies: string[]
          _book: string
          _date: string
          _number: string
        }
        Returns: string
      }
      generate_book_alerts: { Args: never; Returns: number }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      holds_book: { Args: { _book: string; _unit: string }; Returns: boolean }
      is_registry: { Args: never; Returns: boolean }
      issue_outgoing: {
        Args: { _book: string; _out_date: string; _out_number: string }
        Returns: undefined
      }
      mark_movement_seen: { Args: { _movement: string }; Returns: undefined }
      memo_close: { Args: { _id: string }; Returns: undefined }
      memo_next_number: { Args: never; Returns: string }
      memo_save: {
        Args: {
          _body: string
          _date: string
          _id: string
          _kind: string
          _linked: string
          _number: string
          _reply_to: string
          _subject: string
        }
        Returns: string
      }
      memo_send: {
        Args: { _id: string; _targets: string[] }
        Returns: undefined
      }
      my_box: { Args: never; Returns: string }
      my_top_unit: { Args: never; Returns: string }
      my_turn: { Args: { _book: string }; Returns: boolean }
      my_unit: { Args: never; Returns: string }
      my_vehicle_ids: { Args: never; Returns: string[] }
      next_book_serial: {
        Args: { _field: string; _unit?: string }
        Returns: string
      }
      register_incoming: {
        Args: {
          _in_date: string
          _in_number: string
          _priority: string
          _source: string
          _source_date: string
          _source_number: string
          _subject: string
        }
        Returns: string
      }
      registry_refer_many: {
        Args: { _book: string; _units: string[] }
        Returns: undefined
      }
      route_book: {
        Args: { _book_id: string; _department: string }
        Returns: undefined
      }
      save_reply: {
        Args: {
          _body: string
          _book: string
          _date: string
          _number: string
          _subject: string
        }
        Returns: string
      }
      send_to_director: { Args: { _book: string }; Returns: undefined }
      store_add_item: {
        Args: {
          _extra: Json
          _location: string
          _name: string
          _party: string
          _quantity: number
          _serial: string
          _unit: string
        }
        Returns: string
      }
      store_move: {
        Args: {
          _direction: string
          _item: string
          _note: string
          _party: string
          _quantity: number
        }
        Returns: number
      }
      store_next_serial: { Args: { _unit: string }; Returns: string }
      unit_delegate: {
        Args: { _book: string; _section: string }
        Returns: undefined
      }
      unit_delegate_many: {
        Args: { _book: string; _sections: string[] }
        Returns: undefined
      }
      unit_return: { Args: { _book: string }; Returns: undefined }
      update_incoming_number: {
        Args: { _book: string; _in_date: string; _in_number: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "sector_manager" | "employee"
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
  public: {
    Enums: {
      app_role: ["admin", "sector_manager", "employee"],
    },
  },
} as const
