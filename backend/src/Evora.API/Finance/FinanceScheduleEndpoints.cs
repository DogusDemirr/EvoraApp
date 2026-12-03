using Evora.Application.Finance;
using Evora.Domain.Finance;

namespace Evora.API.Finance;

public static partial class FinanceEndpoints
{
    private static void MapSchedules(RouteGroupBuilder g)
    {
        g.MapGet("/recurring-expenses", async (HttpContext c, FinanceService s, CancellationToken ct, int page = 1, int pageSize = 20, string? state = null) =>
            Reply(await s.ListSchedulesAsync(Actor(c), Household(c), new(page, pageSize, Status: state), ct), c)).Produces<FinancePage<ScheduleView>>();
        g.MapPost("/recurring-expenses", async (ScheduleInput r, HttpContext c, FinanceService s, CancellationToken ct) =>
            Reply(await s.CreateScheduleAsync(Actor(c), Household(c), r, ct), c, 201)).Produces<ScheduleView>(201);
        g.MapGet("/recurring-expenses/{id:guid}", async (Guid id, HttpContext c, FinanceService s, CancellationToken ct) =>
            Reply(await s.GetAsync<RecurringExpense>(Actor(c), Household(c), id, ct), c)).Produces<ScheduleView>();
        g.MapPut("/recurring-expenses/{id:guid}", async (Guid id, ScheduleEdit r, HttpContext c, FinanceService s, CancellationToken ct) =>
            Reply(await s.EditScheduleAsync(Actor(c), Household(c), id, r, Version(c), ct), c)).Produces<ScheduleView>();
        g.MapPost("/recurring-expenses/{id:guid}/state", async (Guid id, ScheduleTransition r, HttpContext c, FinanceService s, CancellationToken ct) =>
            Reply(await s.TransitionScheduleAsync(Actor(c), Household(c), id, r, Version(c), ct), c)).Produces<ScheduleView>();
        g.MapGet("/recurring-expenses/{id:guid}/history", async (Guid id, HttpContext c, FinanceService s, CancellationToken ct, int page = 1, int pageSize = 20) =>
            Reply(await s.HistoryAsync<RecurringExpense>(Actor(c), Household(c), id, new(page, pageSize), ct), c)).Produces<FinancePage<FinanceChangeView>>();
        g.MapGet("/recurring-expenses/{id:guid}/preview", async (Guid id, DateOnly fromDate, DateOnly toDateExclusive, HttpContext c, FinanceService s, CancellationToken ct) =>
            Reply(await s.PreviewScheduleAsync(Actor(c), Household(c), id, fromDate, toDateExclusive, ct), c)).Produces<SchedulePreview>();
        g.MapPost("/recurring-expenses/{id:guid}/generate", async (Guid id, GenerateReminders r, HttpContext c, FinanceService s, CancellationToken ct) =>
            Reply(await s.GenerateRemindersAsync(Actor(c), Household(c), id, r, Version(c), ct), c)).Produces<ReminderView[]>();
        g.MapGet("/payment-reminders", async (HttpContext c, FinanceService s, CancellationToken ct, int page = 1, int pageSize = 20,
            DateOnly? fromDate = null, DateOnly? toDateExclusive = null, Guid? scheduleId = null, string? status = null) =>
            Reply(await s.ListRemindersAsync(Actor(c), Household(c), new(page, pageSize, fromDate, toDateExclusive, scheduleId, status), ct), c)).Produces<FinancePage<ReminderView>>();
        g.MapGet("/payment-reminders/{id:guid}", async (Guid id, HttpContext c, FinanceService s, CancellationToken ct) =>
            Reply(await s.GetAsync<PaymentReminder>(Actor(c), Household(c), id, ct), c)).Produces<ReminderView>();
        g.MapGet("/payment-reminders/{id:guid}/history", async (Guid id, HttpContext c, FinanceService s, CancellationToken ct, int page = 1, int pageSize = 20) =>
            Reply(await s.HistoryAsync<PaymentReminder>(Actor(c), Household(c), id, new(page, pageSize), ct), c)).Produces<FinancePage<FinanceChangeView>>();
        g.MapPost("/payment-reminders/{id:guid}/pay", async (Guid id, PayReminder r, HttpContext c, FinanceService s, CancellationToken ct) =>
            Reply(await s.PayReminderAsync(Actor(c), Household(c), id, r, Version(c), ct), c)).Produces<PaymentView>();
    }
}
