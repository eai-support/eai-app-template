'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';

import { CompanySignInForm } from '@/components/company-sign-in/company-sign-in-form';
import { GeneratedWorkflowForm } from '@/components/generated-workflow/workflow-form';
import type { GeneratedWorkflowRuntime } from '@/lib/generated-workflow/runtime-contract';

const DemoPage = dynamic(() =>
  import('@enterpriseaigroup/demo').then((module) => module.DemoPage),
);

interface HomeClientProps {
  generatedWorkflow?: Pick<
    GeneratedWorkflowRuntime,
    'appKey' | 'binding' | 'snapshot' | 'branding' | 'assistantEnabled'
  >;
  runtimeError?: string;
  /** Email-first sign-in for a signed-out visitor (`EAI_COMPANY_SIGN_IN_ENABLED=true`). */
  companySignIn?: boolean;
  /** Why a signed-in person cannot continue (company sign-in required, no workspace). */
  notice?: string;
}

export function HomeClient({
  generatedWorkflow,
  runtimeError,
  companySignIn,
  notice,
}: HomeClientProps) {
  if (runtimeError) {
    return (
      <main className='flex min-h-svh items-center justify-center bg-slate-50 p-6'>
        <section className='max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm'>
          <h1 className='text-xl font-semibold text-slate-950'>
            Workflow unavailable
          </h1>
          <p className='mt-2 text-sm text-slate-600'>
            The deployed workflow snapshot did not pass its integrity check.
          </p>
        </section>
      </main>
    );
  }
  if (notice) {
    return (
      <main className='flex min-h-svh items-center justify-center bg-slate-50 p-6'>
        <section className='max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm'>
          <p className='text-slate-800'>{notice}</p>
          <Link className='mt-4 inline-block underline' href='/auth/signout'>
            Sign out
          </Link>
        </section>
      </main>
    );
  }
  if (companySignIn) {
    return (
      <main className='flex min-h-svh items-center justify-center bg-slate-50 p-6'>
        <CompanySignInForm />
      </main>
    );
  }
  if (!generatedWorkflow) {
    // Replace this fallback with the app's real home experience and keep local
    // ownership of this file during template update merges.
    return <DemoPage />;
  }
  return (
    <div
      data-eai-workflow-ready='true'
      data-eai-workflow-digest={
        generatedWorkflow.binding.workflowTemplate.digest
      }
      data-eai-workflow-title={generatedWorkflow.binding.workflowTemplate.title}
    >
      <GeneratedWorkflowForm
        appKey={generatedWorkflow.appKey}
        binding={generatedWorkflow.binding}
        branding={generatedWorkflow.branding}
        assistantEnabled={generatedWorkflow.assistantEnabled}
        snapshot={generatedWorkflow.snapshot}
      />
    </div>
  );
}
