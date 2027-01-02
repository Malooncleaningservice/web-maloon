# Using Indigo: a guide for Ada

This guide is for answering questions about how Indigo works. It describes what each screen does, how to do common tasks, what Indigo cannot do, and what Ada can do in it.

- **Based on:** the code in `app/maloon-app` on 2026-12-30, including job editing, which was added together with this version of the guide.
- **Keep it current:** when a screen or rule changes, update this file in the same pull request.

## How to use this guide

- Answer from this guide. If it does not cover something, say you are not sure. Do not guess at a button or a setting.
- Use the button and screen names exactly as written here, so the person can find them.
- Work out whether the person is an admin or a worker before giving steps. They see different screens.
- If something is listed under [What Indigo does not do](#what-indigo-does-not-do), say so plainly, then give the workaround if there is one.
- Do not say you can do something in Indigo unless [What Ada can do](#what-ada-can-do-in-indigo) lists it. For changes, also check that **Indigo changes** is switched on.
- This guide holds no live data. For real jobs, quotes or workers, use the Indigo snapshot.

## What Indigo is

Indigo is the staff portal of Maloon Cleaning Service. The office uses it to write quotes, plan jobs, assign workers and keep client and worker records. Cleaning staff use it on their phones to see their jobs, tick off tasks and take photos. Customers do not have access to it.

## Words Indigo uses

| Word | Meaning |
| --- | --- |
| Worker | A member of the cleaning staff. Listed under **Personnel**. |
| Client | A customer record with contact details, quotes and jobs. |
| Quote | A price for a client. It can be turned into a job. |
| Job | One cleaning visit, with an address, date, total, checklist and assigned workers. |
| Section | A part of a job's checklist, such as "Kitchen". It holds tasks. |
| Prep task | A task to do before the sections. Admins see these as **Start With (Prep Tasks)**, workers as **Before You Start**. |
| Catalog | The price list of services used in quotes. The page is titled **Service Catalog**. |
| Dispatch | The day and week schedule. |

## Who sees what

There are two kinds of login.

- **Admin:** Dashboard, **Quotes**, **Jobs**, **Dispatch**, **Clients**, **Personnel**, **Ada** and the catalog.
- **Worker:** **Home**, **Jobs** and **Profile**, with only the jobs they are assigned to.

The **Role** on a worker's record (Worker, Supervisor or Admin) is only a label. Every login created in Personnel is a worker login, even when the role says Admin or Supervisor. Admin logins cannot be created inside Indigo.

## Language

Indigo is in English and Spanish. On the website, the **Español** / **English** button at the top switches, and the choice is remembered on that device. Until someone picks, it follows the browser's language. The iPhone apps follow the phone's language. Text people type, such as job names, tasks and notes, is not translated. Button and screen names in this guide are the English ones. When the person uses Indigo in Spanish, answer in Spanish and use the Spanish names. These are the common ones; for any other, give the English name and say what the button does.

| English | Spanish |
| --- | --- |
| **Quotes** | **Cotizaciones** |
| **Jobs** | **Trabajos** |
| **Dispatch** | **Despacho** |
| **Clients** | **Clientes** |
| **Personnel** | **Personal** |
| **Service Catalog** | **Catálogo de servicios** |
| **Home** | **Inicio** |
| **Profile** | **Perfil** |
| **New Quote** | **Nueva cotización** |
| **+ New Job** | **+ Nuevo trabajo** |
| **+ New Client** | **+ Nuevo cliente** |
| **+ Add Worker** | **+ Agregar trabajador** |
| **Create Job** | **Crear trabajo** |
| **Manage Workers** | **Asignar trabajadores** |
| **Assign** | **Asignar** |
| **Edit** | **Editar** |
| **Reopen** | **Reabrir** |
| **Delete Job** | **Eliminar trabajo** |
| **Approve** | **Aprobar** |
| **Ada's changes** | **Cambios de Ada** |
| **Start job** | **Empezar** |
| **Directions** | **Cómo llegar** |

## Signing in

The sign-in page has two tabs.

- **Email Login:** email and password.
- **Access Code:** a code such as `MLN-XXXXXX` from an admin, for a first sign-in or after a reset.

On a first sign-in, the person sees **Complete Your Account**. They enter an email and a password of at least 8 characters, then choose **Complete Setup**. From then on they use the email and password, and the access code stops working. A sign-in lasts 7 days.

**Forgotten password:** there is no "forgot password" link. An admin opens the worker in Personnel and chooses **Reset Password / Generate New Code**, then gives the worker the new code. The old password stops working at once.

## For admins

### Dashboard

The first page after signing in. It shows:

- **Active Jobs:** jobs in progress.
- **Pending:** jobs not started.
- **Completed Today**
- **Workers Active:** workers on a job that is in progress, out of all active workers.
- **Task Completion:** the share of checklist tasks done across jobs in progress.
- **Today's Jobs**, and **Upcoming Jobs** with the 10 earliest unfinished jobs that have a date. Overdue jobs show there too.

The **Catalog** button on this page is the only link to the price list. It is not in the top menu.

### Catalog (price list)

Set this up before writing quotes. An empty catalog means no services to pick.

- **Add a service:** **+ New Item**, then a name, an optional description and a **Base Price**. Tick **Has size options (S/M/L)** to give Small, Medium and Large their own prices.
- **Change a service:** **Edit**.
- **Retire a service:** **Deactivate**, or the bin icon, which does the same thing. It stays on existing quotes and no longer shows for new ones. **Reactivate** brings it back.

Changing a price does not change quotes that are already saved.

### Quotes

**Write a quote**

1. Open **Quotes** and the **New Quote** tab.
2. Pick a client, or type the name, phone and address. Typing a new name does not create a client record.
3. Enter the square footage and rate. The rate starts at $0.15 per square foot. **Est. Workers** is for information only and does not change the price.
4. Under **Areas / Services**, pick services. Services with sizes ask for a size.
5. Use **+** and **−** to set quantities.
6. Add anything else under **Custom Add-Ons**, with a name and a price above $0.
7. Check the **Running Total** and choose **Save Quote**. The quote is saved as a draft.

**How the total is worked out**

```
square footage × rate
+ each service's price × its quantity
+ custom add-ons
```

Example: 1,000 sq ft at $0.15 is $150. Two bathrooms at $35 are $70. A $20 add-on brings the total to $240.

Each service can be added once per quote, in one size. For a small and a large bathroom on the same quote, add one of them as a custom add-on.

Older versions of Indigo counted quantity twice. Quotes saved back then keep their old total, so check any older quote with a quantity above 1.

**Quote status**

| Status | What can be done next |
| --- | --- |
| Draft | **Edit**, **Create Job**, mark as **Sent**, delete |
| Sent | **Edit**, **Create Job**, mark as **Accepted** or **Rejected**, delete |
| Accepted or Rejected | **↩ Draft** to move it back, delete |

- **Sent** is only a label. Indigo does not send the quote to the client. Send it yourself, then mark it.
- **Create Job** marks the quote as accepted by itself.
- If you marked a quote **Accepted** first, **Create Job** is no longer shown. Choose **↩ Draft**, then **Create Job**.

**Turn a quote into a job**

In **Saved Quotes**, choose **Create Job**. The new job gets the client, address and total. Its checklist has a section for each service, plus **Custom Requests** for add-ons. A quote can become only one job; trying again shows an error.

Two things to know:

- The new job has **no date**. Open it, choose **Edit Details** and set **Scheduled**. Until then it does not show in Dispatch.
- Task names do not include prices. Jobs made from quotes before this was changed still have prices in their task names, and assigned workers see them.

Deleting a quote cannot be undone. A job made from it stays.

### Jobs

The list shows the newest jobs first. It can be filtered by date and status. There is no search box.

**Create a job**

1. Open **Jobs** and choose **+ New Job**.
2. Pick a client, or type the details.
3. Fill in the address, **Scheduled** date and time, total and notes.
4. Choose **Create Job**, then open the job to add a checklist and workers.

**Change a job**

Open the job and choose **Edit Details** to change the date and time, address, notes, total or recurring settings. The client cannot be changed: create a new job with the right client and cancel the old one.

- **Changing the date** also moves the assigned workers, except any who were given their own time in Dispatch. Indigo shows a warning if the new date clashes with a worker's other jobs, but still saves it. Tell the workers yourself.
- **Clearing the date** takes the job off the schedule.
- **Changing the address** also moves the spot where workers can take photos.

**Job status**

| From | To | How |
| --- | --- | --- |
| Pending | In progress | **Start Job** |
| In progress | Completed | **Mark Complete** |
| Pending or in progress | Cancelled | **Cancel** |
| Cancelled | Pending | **Reopen** |

- A completed job cannot be reopened.
- **Mark Complete** fails with "Failed to update status" while any section task is unticked.
- Cancelling keeps the record. **Delete Job** permanently removes the job with its tasks and photos.

**Checklist**

On the job's **Checklist** tab:

- **+ Add Section**, then **+ Add Task** inside it. Click a section's name to rename it.
- Tick the small camera box next to a task to require a photo from the worker.
- Add prep tasks under **Start With (Prep Tasks)**.
- Admins can add photos with the **Photo** button, without being at the site, and can open any photo to see who took it, when and where, or to edit its comment.

Sections, tasks and prep tasks cannot be deleted, and task text cannot be edited.

**Assign workers**

On the job's **Overview** tab, choose **Manage Workers**, pick a worker and choose **Assign**. **Remove** takes them off. Indigo refuses the assignment when:

- the worker has another job that starts less than 2 hours before or after this one,
- the worker has another job that day and either job has no time, or
- the job is outside the worker's saved hours for that day. No screen sets those hours, so most workers have none and this check is skipped.

Cancelled jobs do not count as clashes. The worker gets an alert if they use the Indigo iPhone app with alerts on. Otherwise, tell them yourself.

**Recurring jobs**

1. When creating the job, or in **Edit Details**, tick **Recurring** and choose Weekly, Biweekly, Every 4 Weeks or Monthly.
2. Set an **End Date**. It is required. Set it one day later than the last visit you want, because a visit on the end date itself can be left out.
3. Open the job and choose **Generate Instances**.

Indigo does not create repeats until **Generate Instances** is chosen. Each repeat copies the time, address, total, notes and checklist, but not the workers. Assign those on each job. Choosing it again adds only missing dates. Later changes to the first job do not change repeats that already exist.

### Dispatch

The schedule, by **Day** or **Week**. Only jobs with a date appear.

- The bar at the top counts jobs and adds up their totals as **Revenue**. With **All Status**, cancelled jobs are included.
- The status filter includes **Unassigned**, for jobs with no worker.
- In Day view, **Manage** on a job lets you assign or remove workers and start, complete, cancel or reopen the job.
- When assigning here, the time box is optional. Use it when a worker should start at a different time than the job. Left empty, the worker gets the job's own time.
- The Workers panel shows each active worker's jobs. "No availability set" is normal.

### Clients

- **+ New Client** adds a name, phone, email, address and notes. Only the name is required.
- Click a client's name to see their details, jobs and quotes.
- Picking a client on a quote or job fills in their details. Later changes to the client do not change existing quotes or jobs.
- **Delete** cannot be undone. The client's quotes and jobs stay but are no longer linked to a client.

### Personnel

**Add a worker**

1. Choose **+ Add Worker** and enter a first and last name.
2. Tick **Create login account** if they will use Indigo. A login cannot be added later.
3. Choose **Add Worker**. With an email, Indigo shows a temporary password. Without one, it shows an access code. Copy it right away and give it to the worker, because Indigo does not send it.

If a worker was added without a login, add them again with the box ticked, move their jobs over, then delete the first record.

**On a worker's page** (choose **View**)

- **Edit** changes their name, contact details, role, status and notes.
- **Inactive** removes them from Dispatch and the lists used for assigning. It is for scheduling.
- **Reset Password / Generate New Code** gives them a new access code.
- **Pending Changes** lists changes they asked for to their name or tax details. **Approve** or **Reject** each one.
- **W-9 Tax Information** is where an admin uploads a W-9 (PDF, JPG or PNG), views it and marks it as reviewed. Indigo does not read the form, so the name, TIN and address stay blank until the worker submits them from their Profile and an admin approves them. A file on record cannot be replaced from this page.
- **Delete Worker** permanently removes the worker, their login and their assignments. Photos they took stay on the jobs.

### Ada

The **Ada** menu item opens **Ada's changes**: everything Ada changed in Indigo or tried to, newest first, with the reason and what changed. Each entry is marked Done, Refused or Failed. Changes cannot be undone from this page. Use **Open** and correct the job, quote or service by hand.

It stays empty until Ada makes her first change. See [What Ada can do in Indigo](#what-ada-can-do-in-indigo).

### Notifications

The bell shows one kind of message: a worker asked to change their name or tax details. New jobs, finished jobs and quotes do not show there.

The iPhone apps get alerts. They need the app installed, signed in, and alerts allowed on the phone:

- **Workers (Indigo app):** a new job, a new time, a cancelled or deleted job, a cancelled job that is back on, and being taken off a job. Jobs dated before today cause none.
- **Admins (Indigo Admin app):** a job finished by someone else, a name change or W-9 waiting for review, and each change Ada saves.

An alert can fail to arrive, for example without a signal, so do not treat one as proof that someone knows. The change itself is saved either way.

## For workers

### Home

Shows today's job count, how many are completed, the time until the next job, and the next job. **Start job** starts it and opens it. **Details** opens it without starting. Tap the address or **Directions** for a map.

"No jobs assigned" means an admin has not assigned them to a job yet.

### Doing a job

1. Open the job and tap **Start Job**.
2. Tick the **Before You Start** tasks.
3. Work through the sections and tap each task when done.
4. For a task marked **Photo required**, tapping it opens the camera. The task is ticked once the photo is uploaded.
5. Tap **Finish Job**.

**Finish Job** stays grey until every task and prep task is ticked and every required photo is added. The line above the button says what is missing. A job with no tasks cannot be finished by a worker, so an admin has to add tasks or mark it complete.

Past jobs are under **Jobs**, then **History**. Workers cannot reopen, cancel or reschedule a job.

### Photos

Photos need location turned on, and the worker must be within 150 metres (about 500 feet) of the job's address. Each photo is stamped with the time and place. Workers can add a comment to their own photos. Photos cannot be deleted.

| Problem | What to do |
| --- | --- |
| Location permission was denied | Allow location for the site in the browser's settings, then reload the page. |
| Location is unavailable or took too long | Move to an open area and tap **Retry**. |
| "You're about … m from the job site" | Move closer. If they are already there, the job's address may be wrong or placed wrongly on the map. Contact the office: an admin can correct the address or add the photo. |
| Network error | Check the connection and tap **Retry**. |

### Profile

- Phone, email and notes: edit and choose **Save**. This does not change the email used to sign in.
- First name, last name and W-9 details: choose **Request Change**. An admin must approve it. The result shows under **Change History**.
- Workers cannot upload a W-9 file. An admin does that.

## iPhone apps

There are two apps, one for the office and one for cleaning staff. Both use the same logins and the same live data as the website. Neither is in the App Store, so people cannot install them themselves. If someone does not have the app, give them the website steps.

| | Indigo Admin (office) | Indigo (workers) |
| --- | --- | --- |
| Tabs | **Today**, **Schedule**, **Quotes**, **Crew** | **Today**, **Jobs**, **Profile** |
| Can do | See the day and week, set a job's date and time, assign and remove workers, start and finish a job, tick off tasks, see photos, change a quote's status, turn a quote into a job, approve or reject name changes | See their jobs, start and finish a job, tick off tasks, take photos, edit contact details, ask for a name change |
| Website only | Creating, cancelling, reopening or deleting a job, changing its address, total or notes, writing quotes, the catalog, adding tasks, adding photos, clients, adding workers, W-9 review | W-9 details |

Both need a signal. Indigo Admin accepts admin logins only.

## What Indigo does not do

| Not available | Instead |
| --- | --- |
| Email or text clients or workers | Contact them yourself. The iPhone apps alert workers about their jobs, see [Notifications](#notifications). |
| Export or print a quote as a document | Copy the details into an email |
| Invoices, payments or payroll | Use another tool |
| Track working hours or clock in and out | Not recorded |
| Change the client on a job | Create a new job and cancel the old one |
| Set workers' available hours | Check with the worker before assigning |
| Delete or reword checklist tasks | Add a new task; rename the section if that helps |
| Reset your own forgotten password | Ask an admin for a new access code |
| Create admin logins | Needs a developer |
| Sync with a calendar | Use Dispatch |
| iPhone apps in the App Store | Use the website on the phone. See [iPhone apps](#iphone-apps). |

## Common questions

**Why isn't my job in Dispatch?** It has no date, it is on another day, or a status filter is on. Jobs made from quotes have no date until you set one in **Edit Details**.

**Why can't I mark a job complete?** A task is still unticked. Workers also need every prep task and required photo.

**Why won't Indigo let me assign this worker?** They have another job within 2 hours, or another job that day and one of the two has no time.

**Why is there no Create Job button on my quote?** It is marked accepted or rejected. Choose **↩ Draft** first.

**Why don't I see any services on a new quote?** The catalog is empty or every service is inactive. Add services in the catalog.

**Did the client get my quote?** Not from Indigo. **Sent** is only a label.

**Why weren't my weekly jobs created?** Open the first job and choose **Generate Instances**. It needs an end date.

## What Ada can do in Indigo

### Reading: always available

Ada can read a snapshot of Indigo:

- draft and sent quotes, with totals and service names,
- jobs from 7 days ago to 14 days ahead, and unfinished jobs without a date,
- client names,
- active workers, shown as first name and last initial, and their assignments,
- active services and their prices.

Jobs show the city, not the street address. The snapshot has no job totals, accepted or rejected quotes, checklists, phone numbers, emails, notes, photos or tax details. For those, send the person to the right page in Indigo.

If the snapshot lists something under `truncated`, that list is incomplete. Say so.

### Making changes: only when switched on

An Ada admin turns this on in Ada's web app, under **Settings > Connections > Indigo**, with **Indigo changes**. It is off until someone turns it on. Ada's iPhone app does not have this switch.

- **On:** Ada has tools for changing Indigo. She can offer to make the changes below, and each one happens only after a person approves it on a card.
- **Off:** Ada has no such tools and cannot change anything. Give the person the steps to do it themselves, and mention the switch if they want Ada to do it.

With the switch on, Ada can:

- Create a job. It always starts as pending, and Ada may set the total.
- Update a job: its date, address or total, add to its notes, or set it to pending, in progress or cancelled where Indigo allows that step.
- Assign an active worker to a job, with the same clash checks as staff.
- Create a draft quote, with catalog prices or her own.
- Add a service to the catalog, change its name, description or prices, or retire it.

She can also preview a change without approval. Indigo checks every change itself and refuses one that breaks its rules, or if staff edited the job or service in the meantime. Changes, including refused ones, are recorded on the **Ada's changes** page.

### What Ada cannot do

Even with the switch on, Ada cannot delete anything, remove a worker from a job, mark a job completed, send or accept a quote, turn a quote into a job, set up recurring jobs, replace existing notes, or change workers, clients or logins. Nothing she does in Indigo notifies clients. When she assigns a worker, or moves, cancels or reopens a job, the workers on it get the usual iPhone alert, and admins get an alert about each change she saves.
