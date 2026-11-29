Feature: Repeat is unavailable

  Scenario: The composer shows Repeat as coming soon for a scheduled to-do
    Given I start with onboarding already completed
    When I go to the Inbox
    And I open the task composer
    And I change the composer destination from "Inbox" to "Scheduled"
    Then the composer shows Repeat as coming soon and disabled

  Scenario: The task editor shows Repeat as coming soon
    Given I start with onboarding already completed
    And I go to the Inbox
    And I create the following tasks:
      | name         |
      | Water plants |
    When I open the saved task "Water plants"
    Then the task editor shows Repeat as coming soon and disabled

  Scenario: A to-do saved with a repeat completes without a copy
    Given the Inbox contains "Water plants" saved with a weekly repeat
    When I complete the task "Water plants" in the Inbox
    Then the Inbox has no open to-do "Water plants"
    And "Water plants" is saved without a repeat
