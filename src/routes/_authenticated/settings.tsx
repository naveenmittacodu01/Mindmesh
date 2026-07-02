import { createFileRoute } from "@tanstack/react-router";
import { ModulePage } from "@/components/module-page";
import { Settings as SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — MindMesh" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const [profile, setProfile] = useState({ full_name: "", institution: "", field_of_study: "", year_of_study: "" });
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      setEmail(u.user.email ?? "");
      const { data } = await supabase.from("profiles").select("full_name, institution, field_of_study, year_of_study").eq("id", u.user.id).maybeSingle();
      if (data) setProfile({
        full_name: data.full_name ?? "",
        institution: data.institution ?? "",
        field_of_study: data.field_of_study ?? "",
        year_of_study: data.year_of_study ?? "",
      });
    })();
  }, []);

  const save = async () => {
    setSaving(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setSaving(false); return; }
    const { error } = await supabase.from("profiles").upsert({ id: u.user.id, ...profile });
    setSaving(false);
    if (error) toast.error("Couldn't save", { description: error.message });
    else toast.success("Profile saved.");
  };

  return (
    <ModulePage eyebrow="Account" title="Settings" description="Manage your profile and preferences." icon={SettingsIcon}>
      <div className="max-w-xl space-y-6 rounded-2xl border border-border/60 bg-surface/40 p-6">
        <div className="space-y-1.5">
          <Label>Email</Label>
          <Input value={email} disabled />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fn">Full name</Label>
          <Input id="fn" value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="inst">Institution</Label>
            <Input id="inst" value={profile.institution} onChange={(e) => setProfile({ ...profile, institution: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="field">Field of study</Label>
            <Input id="field" value={profile.field_of_study} onChange={(e) => setProfile({ ...profile, field_of_study: e.target.value })} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="year">Year</Label>
          <Input id="year" value={profile.year_of_study} onChange={(e) => setProfile({ ...profile, year_of_study: e.target.value })} placeholder="e.g. 3rd year" />
        </div>
        <Button variant="brand" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
      </div>
    </ModulePage>
  );
}
