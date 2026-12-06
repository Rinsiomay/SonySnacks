"use client";

import { Eye, EyeOff } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";

import { Button } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import { TextField } from "@/components/shared/field";

import { submitMockLogin, type LoginErrors } from "./actions";

const initialErrors: LoginErrors = {};
const formField = "border-0! p-asah-0!";

export function LoginForm() {
  const [errors, submit, pending] = useActionState(submitMockLogin, initialErrors);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const PasswordIcon = passwordVisible ? EyeOff : Eye;

  useEffect(() => {
    if (!pending && (errors.username || errors.password)) {
      formRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
    }
  }, [errors, pending]);

  return (
    <form ref={formRef} action={submit} noValidate className="grid gap-asah-20">
      {(errors.username || errors.password) && (
        <FeedbackState state="error" title="Lengkapi isian" description="Isi kolom yang ditandai untuk masuk." />
      )}
      <fieldset disabled={pending} className="grid min-w-0 gap-asah-16">
        <TextField
          name="username"
          label="Username"
          placeholder="Masukkan username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          error={errors.username}
          fieldClassName={formField}
        />
        <TextField
          id="login-password"
          name="password"
          label="Kata sandi"
          placeholder="Masukkan kata sandi"
          autoComplete="current-password"
          required
          type={passwordVisible ? "text" : "password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
          fieldClassName={formField}
          endControl={(
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 px-asah-0!"
              aria-controls="login-password"
              aria-label={passwordVisible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
              onClick={() => setPasswordVisible(!passwordVisible)}
            >
              <PasswordIcon aria-hidden="true" size={20} />
            </Button>
          )}
        />
      </fieldset>
      <Button type="submit" disabled={pending}>
        {pending ? "Sedang masuk…" : "Masuk"}
      </Button>
    </form>
  );
}
