'use client'

import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { User } from '@/payload-types'
import { useAuth } from '@/providers/Auth'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

type FormData = {
  email: string
  name: User['name']
}

/** Name and optional email. There is no password: users sign in with mobile + one-time code. */
export const AccountForm: React.FC = () => {
  const { setUser, user } = useAuth()

  const {
    formState: { errors, isLoading, isSubmitting, isDirty },
    handleSubmit,
    register,
    reset,
  } = useForm<FormData>()

  const router = useRouter()

  const onSubmit = useCallback(
    async (data: FormData) => {
      if (!user) return
      const response = await fetch(`${process.env.NEXT_PUBLIC_SERVER_URL}/api/users/${user.id}`, {
        body: JSON.stringify({ email: data.email || null, name: data.name }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'PATCH',
      })

      if (response.ok) {
        const json = await response.json()
        setUser(json.doc)
        toast.success('Successfully updated account.')
        reset({ name: json.doc.name, email: json.doc.email ?? '' })
      } else {
        toast.error('There was a problem updating your account.')
      }
    },
    [user, setUser, reset],
  )

  useEffect(() => {
    if (user === null) {
      router.push(
        `/login?error=${encodeURIComponent(
          'You must be logged in to view this page.',
        )}&redirect=${encodeURIComponent('/account')}`,
      )
    }

    // Once user is loaded, reset form to have default values
    if (user) reset({ name: user.name, email: user.email ?? '' })
  }, [user, router, reset])

  return (
    <form className="max-w-xl" onSubmit={handleSubmit(onSubmit)}>
      <div className="flex flex-col gap-8 mb-8">
        <FormItem>
          <Label htmlFor="mobile" className="mb-2">
            Mobile
          </Label>
          <Input dir="ltr" disabled id="mobile" type="tel" value={user?.mobile ?? ''} />
        </FormItem>

        <FormItem>
          <Label htmlFor="name" className="mb-2">
            Name
          </Label>
          <Input
            id="name"
            {...register('name', { required: 'Please provide a name.' })}
            type="text"
          />
          {errors.name && <FormError message={errors.name.message} />}
        </FormItem>

        <FormItem>
          <Label htmlFor="email" className="mb-2">
            Email Address (optional)
          </Label>
          <Input id="email" {...register('email')} type="email" />
          {errors.email && <FormError message={errors.email.message} />}
        </FormItem>
      </div>
      <Button disabled={isLoading || isSubmitting || !isDirty} type="submit" variant="default">
        {isLoading || isSubmitting ? 'Processing' : 'Update Account'}
      </Button>
    </form>
  )
}
