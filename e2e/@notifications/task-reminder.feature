@notifications
Feature: Task reminders

  Scenario: A reminder notifies at its time and opens its to-do
    Given I start with onboarding already completed
    And I go to the Inbox
    And I create the following tasks:
      | name             |
      | Call the dentist |
    When I set the reminder of "Call the dentist" to "In 3 hours"
    And I close the task editor
    And the reminder time comes
    Then I get a notification "Call the dentist"
    And "Call the dentist" has no reminder
    When I open the notification "Call the dentist"
    Then the task editor shows "Call the dentist"

  Scenario: A missed reminder notifies when the app opens
    Given the to-do "Call the dentist" had a reminder 1 hour ago while the app was closed
    When I open FreeZen
    Then I get a notification "Call the dentist"
    And "Call the dentist" has no reminder

  Scenario Outline: A reminder is cancelled when I <action> its to-do
    Given the Inbox contains the to-do "Call the dentist" with a reminder in 1 minute
    When I <action> the to-do "Call the dentist"
    And the reminder time comes
    Then I get no notification

    Examples:
      | action                   |
      | complete                 |
      | remove the reminder from |

  Scenario: Changing the reminder time moves the notification
    Given the Inbox contains the to-do "Call the dentist" with a reminder in 1 minute
    When I change the reminder of "Call the dentist" to "In 3 hours"
    And the old reminder time comes
    Then I get no notification
    When the new reminder time comes
    Then I get a notification "Call the dentist"

  Scenario: Setting a reminder with notifications blocked offers to turn them on
    Given notifications are blocked
    And the Inbox contains the to-do "Call the dentist"
    When I set the reminder of "Call the dentist" to "In 3 hours"
    Then the task editor shows that notifications are off with an option to turn them on

  @device-sync
  Scenario: Reminder changes and deliveries reach the other device
    Given two paired devices share the to-dos "Call the dentist" and "Pay rent" with reminders in 1 minute
    When the second device removes the reminder from "Pay rent"
    And the second device goes offline
    And the reminder time comes
    Then the first device gets a notification "Call the dentist" and none for "Pay rent"
    When the second device reconnects
    Then "Call the dentist" has no reminder on the second device
    And the second device gets no notification

  @android
  Scenario: A reminder notifies while the app is in the background and opens its to-do
    Given the Inbox contains the to-do "Call the dentist" with a reminder in 1 minute
    When I put the app in the background
    And the reminder time comes
    Then I get a notification "Call the dentist"
    When I open the notification "Call the dentist"
    Then the task editor shows "Call the dentist"
    And I get no second notification
    And "Call the dentist" has no reminder
