import { ForbiddenError, internal_getRequestContext, Permission, PluginCommonModule, VendurePlugin } from '@vendure/core';
import gql from 'graphql-tag';
import { CareResolver, manageCare, readCare } from './customer-care';
import { PreferenceResolver } from './preferences';

@VendurePlugin({
    imports: [PluginCommonModule],
    compatibility: '^3.9.0',
    dashboard: './dashboard/index.tsx',
    configuration: config => {
        config.authOptions.customPermissions.push(readCare, manageCare);
        // In 3.9 a channel header alone otherwise enrolls an existing shopper.
        config.authOptions.customerChannelAssignmentStrategy = { canAssignCustomerToChannel: () => false };
        // The native customer-detail table queries Customer.orders directly. Vendure
        // guards the root orders query but not this nested Admin API field.
        config.apiOptions.apolloServerPlugins.push({
            async requestDidStart() {
                return {
                    async executionDidStart() {
                        return {
                            willResolveField({ info, contextValue }) {
                                if (info.parentType.name !== 'Customer' || info.fieldName !== 'orders') return;
                                const { req } = contextValue as { req: Parameters<typeof internal_getRequestContext>[0] };
                                const ctx = internal_getRequestContext(req);
                                if (ctx.apiType === 'admin' && !ctx.userHasPermissions([Permission.ReadOrder])) {
                                    throw new ForbiddenError();
                                }
                            },
                        };
                    },
                };
            },
        });
        return config;
    },
    adminApiExtensions: {
        schema: gql`
            type CustomerSale { id: ID!, code: String!, state: String! }
            type NetPayment { currencyCode: String!, amount: String! }
            type CustomerSales { count: Int!, latest: CustomerSale, payments: [NetPayment!]! }
            type CustomerChoice { medium: String!, choice: Boolean, changedAt: DateTime }
            type FollowUp {
                id: ID!, customerId: ID!, customer: String!, subject: String!, dueDate: String!
                creator: String!, actor: String!, createdAt: DateTime!, updatedAt: DateTime!
                completedAt: DateTime, overdue: Boolean!
            }
            enum FollowUpFilter { OPEN TODAY OVERDUE COMPLETED }
            enum FollowUpAction { RESCHEDULE COMPLETE REOPEN }
            type FollowUpPage { items: [FollowUp!]!, hasMore: Boolean! }
            type CustomerOverview { sales: CustomerSales, choices: [CustomerChoice!], next: FollowUp }
            extend type Query {
                customerOverview(customerId: ID!): CustomerOverview!
                followUps(filter: FollowUpFilter!, skip: Int! = 0): FollowUpPage!
            }
            extend type Mutation {
                addServiceNote(customerId: ID!, note: String!): Boolean!
                createFollowUp(customerId: ID!, subject: String!, dueDate: String!): Boolean!
                changeFollowUp(id: ID!, customerId: ID!, action: FollowUpAction!, dueDate: String): Boolean!
            }
        `,
        resolvers: [CareResolver],
    },
    shopApiExtensions: {
        schema: gql`
            type CommunicationChoice {
                medium: String!, choice: Boolean, changedAt: DateTime, available: Boolean!
            }
            type CommunicationPreferences { revision: String!, choices: [CommunicationChoice!]! }
            extend type Query { myCommunicationPreferences: CommunicationPreferences! }
            extend type Mutation {
                saveCommunicationPreferences(revision: String!, email: Boolean, whatsapp: Boolean): CommunicationPreferences!
            }
        `,
        resolvers: [PreferenceResolver],
    },
})
export class CustomerCarePlugin {}
